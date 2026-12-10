import { SponsorDto } from './sponsors.dto';
import { TopAnswerDto } from './community-feed.dto';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { IdentitySnapshotDto } from './identity.dto';
import { PlanAnchorDto, PlanFileDto, PlanListQueryDto, PlanRecordDto } from './shared.dto';

export class SpaceInputDto {
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sectionCode?: string;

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
  @ApiPropertyOptional({ enum: ['ACTIVE', 'ARCHIVED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'ARCHIVED'])
  status?: 'ACTIVE' | 'ARCHIVED';
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class SpaceDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: String }) sectionCode?: string;
  @ApiProperty({ type: Boolean }) canWrite!: boolean;
  @ApiProperty({ type: Boolean }) canModerate!: boolean;
  @ApiProperty({ type: 'integer', minimum: 0 }) moderatorCount!: number;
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
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  workId?: string;
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  eventId?: string;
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

export class EntityTagInputDto {
  @ApiProperty({ enum: ['TEAM', 'SHOW', 'PERSON', 'ORG', 'EVENT', 'MUSIC'] })
  @IsIn(['TEAM', 'SHOW', 'PERSON', 'ORG', 'EVENT', 'MUSIC'])
  entityType!: string;
  @ApiProperty({ type: String, maxLength: 64 }) @IsString() @MaxLength(64) entityId!: string;
}
export class EntityTagDto extends EntityTagInputDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: '详情路由标识；节目和曲目使用 entityId。后台失效引用为 null',
  })
  slug!: string | null;
  @ApiProperty({ type: String, nullable: true }) name!: string | null;
  @ApiProperty({ enum: ['AUTHOR', 'SYSTEM', 'EDITOR'] }) source!: string;
  @ApiProperty({ type: Boolean }) confirmed!: boolean;
}
export class CommunityPostInputDto {
  @ApiPropertyOptional({ type: Boolean }) @IsOptional() @IsBoolean() draft?: boolean;
  @ApiPropertyOptional({ type: String, isArray: true, maxItems: 9 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(9)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  fileIds?: string[];
  @ApiPropertyOptional({ type: () => EntityTagInputDto, isArray: true, maxItems: 20 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => EntityTagInputDto)
  entityTags?: EntityTagInputDto[];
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
  @ApiProperty({ type: () => TopAnswerDto, nullable: true }) topAnswer!: TopAnswerDto | null;
  @ApiProperty({ type: () => EntityTagDto, isArray: true }) entityTags!: EntityTagDto[];
  @ApiProperty({ type: () => PlanFileDto, isArray: true }) images!: PlanFileDto[];
  @ApiPropertyOptional({ type: String }) moderationCaseId?: string;
  @ApiProperty({ type: Boolean }) canEdit!: boolean;
  @ApiProperty({ type: Boolean }) canReply!: boolean;
  @ApiProperty({ type: Boolean }) canAccept!: boolean;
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
  @ApiProperty({
    enum: ['USEFUL', 'LIKE', 'EXPERT_ENDORSE'],
    isArray: true,
    description: '当前用户已做的反应；匿名读取为空数组',
  })
  viewerReactions!: ('USEFUL' | 'LIKE' | 'EXPERT_ENDORSE')[];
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

export class CommunityCommentQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  clinicSessionId?: string;
  @ApiPropertyOptional({ type: String, maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  skillTag?: string;
}

export class CommunityCommentDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: String }) moderationCaseId?: string;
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
  @ApiProperty({ type: String, nullable: true })
  authorUserId!: string | null;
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
  @ApiProperty({ type: Boolean }) end!: boolean;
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
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) liveSessionId?: string;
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
  @ApiPropertyOptional({ enum: ['DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'OPEN', 'CLOSED', 'PUBLISHED'])
  status?: 'DRAFT' | 'OPEN' | 'CLOSED' | 'PUBLISHED';
}

export class ClinicSessionDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: SponsorDto, nullable: true }) sponsor?: SponsorDto | null;
  @ApiPropertyOptional() liveSessionId?: string;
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
  @ApiPropertyOptional({ type: () => PlanAnchorDto, isArray: true, maxItems: 20 })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => PlanAnchorDto)
  anchors?: PlanAnchorDto[];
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

export class ClinicSkillSummaryDto {
  @ApiProperty({ type: String }) code!: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) count!: number;
}

export class ClinicSubmissionDto extends PlanRecordDto {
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
  @ApiProperty({ type: String }) teamId!: string;
  @ApiProperty({ type: () => PlanAnchorDto, isArray: true }) anchors!: PlanAnchorDto[];
  @ApiProperty({ type: 'integer', minimum: 0 }) reviewCount!: number;
  @ApiProperty({ type: () => ClinicSkillSummaryDto, isArray: true })
  skillSummary!: ClinicSkillSummaryDto[];
  @ApiProperty({ type: Boolean }) canReview!: boolean;
  @ApiProperty({ type: Boolean }) canPublish!: boolean;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) publishedAt?: string;
}

export class ClinicQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional({ description: '按已发布且作者有效的点评技能筛选' })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  skillTag?: string;
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sessionId?: string;
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  showId?: string;
}

export class ClinicSubmissionDecisionDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty({ enum: ['ACCEPTED', 'DECLINED'] })
  @IsIn(['ACCEPTED', 'DECLINED'])
  status!: 'ACCEPTED' | 'DECLINED';
}

export class ClinicPublishDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiProperty({ enum: ['EXPERTS', 'TEAM', 'PUBLIC'] })
  @IsIn(['EXPERTS', 'TEAM', 'PUBLIC'])
  visibility!: 'EXPERTS' | 'TEAM' | 'PUBLIC';
}

export class ClinicDraftPointDto {
  @ApiProperty({ type: () => PlanAnchorDto }) anchor!: PlanAnchorDto;
  @ApiProperty({ type: String }) body!: string;
}

export class ClinicDraftDto {
  @ApiProperty({ type: String }) provider!: string;
  @ApiProperty({ type: String, format: 'date-time' }) generatedAt!: string;
  @ApiProperty({ type: () => ClinicDraftPointDto, isArray: true }) points!: ClinicDraftPointDto[];
}

export class ClinicPlaybackDto {
  @ApiProperty({ type: String, format: 'uri' }) url!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: string;
}

export class ContributionDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  kind!: string;
  @ApiProperty({ type: 'integer' })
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

export class CommunityQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional({ type: String, maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  spaceId?: string;
  @ApiPropertyOptional({ enum: ['QUESTION', 'ANSWER', 'ARTICLE', 'UPDATE', 'NOTICE', 'CLINIC'] })
  @IsOptional()
  @IsIn(['QUESTION', 'ANSWER', 'ARTICLE', 'UPDATE', 'NOTICE', 'CLINIC'])
  type?: string;
}
export class CommunityPostDetailDto extends CommunityPostDto {
  @ApiProperty({ type: () => CommunityPostDto, isArray: true }) answers!: CommunityPostDto[];
}
export class SpaceMemberInputDto {
  @ApiProperty({ type: String, maxLength: 64 }) @IsString() @MaxLength(64) userId!: string;
  @ApiProperty({ enum: ['OWNER', 'ADMIN', 'MEMBER', 'READONLY'] })
  @IsIn(['OWNER', 'ADMIN', 'MEMBER', 'READONLY'])
  role!: string;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsDateString()
  mutedUntil?: string | null;
}
export class SpaceMemberPatchDto extends PartialType(SpaceMemberInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'REMOVED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'REMOVED'])
  status?: string;
}
export class SpaceMemberDto extends PlanRecordDto {
  @ApiProperty({ type: String }) spaceId!: string;
  @ApiProperty({ type: String }) userId!: string;
  @ApiProperty({ type: String }) displayName!: string;
  @ApiProperty({ enum: ['OWNER', 'ADMIN', 'MEMBER', 'READONLY'] }) role!: string;
  @ApiProperty({ enum: ['ACTIVE', 'REMOVED'] }) status!: string;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) mutedUntil?: string;
}
export class TrustLevelDto {
  @ApiProperty({ type: String }) id!: string;
  @ApiProperty({ type: String }) userId!: string;
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 4 }) level!: number;
  @ApiProperty({ type: 'integer' }) points!: number;
  @ApiProperty({ type: 'integer', nullable: true }) overrideLevel!: number | null;
  @ApiProperty({ type: String, isArray: true }) reasons!: string[];
  @ApiProperty({ type: String, format: 'date-time' }) computedAt!: string;
  @ApiProperty({ type: 'integer' }) version!: number;
}
export class TrustOverrideDto {
  @ApiProperty({ type: 'integer', nullable: true, minimum: 0, maximum: 4 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4)
  overrideLevel!: number | null;
  @ApiProperty({ type: String, maxLength: 200 }) @IsString() @MaxLength(200) reason!: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) version!: number;
}
export class CommunityDigestDto extends PlanRecordDto {
  @ApiProperty({ type: String }) userId!: string;
  @ApiProperty({ type: String }) week!: string;
  @ApiProperty({ enum: ['DRAFT', 'APPROVED', 'SENT', 'CANCELLED'] }) status!: string;
  @ApiProperty({ type: () => CommunityPostDto, isArray: true }) posts!: CommunityPostDto[];
  @ApiPropertyOptional({ type: String, format: 'date-time' }) sentAt?: string;
  @ApiPropertyOptional({ type: String }) provider?: string;
}
