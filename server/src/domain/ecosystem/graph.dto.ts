import { SponsorDto } from './sponsors.dto';
import { PaginationDto } from '../../common/pagination';
import { IsDefined } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType, OmitType, PickType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  IsNumber,
  Min,
  IsObject,
  IsString,
  MaxLength,
  IsDateString,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  IsOptional,
} from 'class-validator';
import {
  PlanRecordDto,
  PlanFileDto,
  PlanTargetDto,
  PlanMetricValueDto,
  PlanListQueryDto,
} from './shared.dto';

export class PersonInputDto {
  @ApiPropertyOptional({
    type: Boolean,
    default: true,
    description: '未关联账号时，未成年或年龄未核实均设为 true。',
  })
  @IsOptional()
  @IsBoolean()
  isMinor?: boolean;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  slug!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  displayName!: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  names?: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  avatarFileId?: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  bio?: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  country?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  city?: string;
  @ApiProperty({ enum: ['PUBLIC', 'TEAM', 'PRIVATE'], default: 'PRIVATE' })
  @IsIn(['PUBLIC', 'TEAM', 'PRIVATE'])
  visibility!: 'PUBLIC' | 'TEAM' | 'PRIVATE';
}

export class PersonPatchDto extends PartialType(PersonInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class PersonDto extends PlanRecordDto {
  @ApiProperty({ type: Boolean }) isMinor!: boolean;
  @ApiProperty({ type: 'string', maxLength: 200 })
  slug!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  displayName!: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  names?: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  avatarFileId?: string;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  bio?: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  country?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  city?: string;
  @ApiProperty({ enum: ['PUBLIC', 'TEAM', 'PRIVATE'] })
  visibility!: 'PUBLIC' | 'TEAM' | 'PRIVATE';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  userId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  expertId?: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'HIDDEN', 'MERGED'] })
  status!: 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | 'MERGED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  mergedIntoId?: string;
}

export class TeamMemberInputDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  personId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  userId?: string;
  @ApiProperty({
    enum: ['LEADER', 'TEACHER', 'COACH', 'SECTION_LEADER', 'MEMBER', 'ALUMNI', 'STAFF'],
  })
  @IsIn(['LEADER', 'TEACHER', 'COACH', 'SECTION_LEADER', 'MEMBER', 'ALUMNI', 'STAFF'])
  role!: 'LEADER' | 'TEACHER' | 'COACH' | 'SECTION_LEADER' | 'MEMBER' | 'ALUMNI' | 'STAFF';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sectionCode?: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  fromYear?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  toYear?: number;
}

export class TeamMemberPatchDto extends PartialType(TeamMemberInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class TeamMemberDto extends PlanRecordDto {
  @ApiPropertyOptional() nickname?: string;
  @ApiPropertyOptional() sectionName?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  personId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  userId?: string;
  @ApiProperty({
    enum: ['LEADER', 'TEACHER', 'COACH', 'SECTION_LEADER', 'MEMBER', 'ALUMNI', 'STAFF'],
  })
  role!: 'LEADER' | 'TEACHER' | 'COACH' | 'SECTION_LEADER' | 'MEMBER' | 'ALUMNI' | 'STAFF';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  sectionCode?: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  fromYear?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  toYear?: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ enum: ['INVITED', 'PENDING', 'CONFIRMED', 'REJECTED', 'LEFT'] })
  status!: 'INVITED' | 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'LEFT';
  @ApiProperty({ enum: ['CLAIM', 'INVITE', 'APPLY', 'REGISTRATION', 'IMPORT', 'ADMIN'] })
  joinMethod!: 'CLAIM' | 'INVITE' | 'APPLY' | 'REGISTRATION' | 'IMPORT' | 'ADMIN';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  confirmedBy?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  graduatedAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  lastShowId?: string;
}

export class TeamRosterMemberDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ enum: ['NICKNAME', 'DOT'] })
  displayMode!: 'NICKNAME' | 'DOT';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  nickname?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  sectionCode?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  role!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  personId?: string;
}

export class TeamJoinInputDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  message?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sectionCode?: string;
}

export class ShowInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  seasonId!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  theme?: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  @IsOptional()
  @IsObject()
  description?: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  coverFileId?: string;
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  bpm?: number;
}

export class ShowPatchDto extends PartialType(ShowInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class ShowDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  seasonId!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  title!: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  theme?: Record<string, string>;
  @ApiPropertyOptional({ type: 'object', additionalProperties: { type: 'string' } })
  description?: Record<string, string>;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  coverFileId?: string;
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  bpm?: number;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'HIDDEN', 'MERGED'] })
  status!: 'DRAFT' | 'PUBLISHED' | 'HIDDEN' | 'MERGED';
  @ApiProperty({ enum: ['REGISTRATION', 'TEAM', 'ADMIN', 'IMPORT'] })
  source!: 'REGISTRATION' | 'TEAM' | 'ADMIN' | 'IMPORT';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  mergedIntoId?: string;
}

export class ShowWorkInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  workId!: string;
}

export class CreditInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  showId!: string;
  @ApiProperty({ enum: ['PERSON', 'ORG', 'NAME_ONLY'] })
  @IsIn(['PERSON', 'ORG', 'NAME_ONLY'])
  subjectType!: 'PERSON' | 'ORG' | 'NAME_ONLY';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  subjectId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nameText?: string;
  @ApiProperty({
    enum: [
      'CHOREOGRAPHER',
      'DRILL_DESIGNER',
      'ARRANGER',
      'VISUAL_DESIGNER',
      'COSTUME',
      'FLAG_DESIGN',
      'FLAG_PRODUCTION',
      'PROPS',
      'EQUIPMENT',
      'SECTION_COACH',
      'PRODUCER',
      'MEDIA',
      'OTHER',
    ],
  })
  @IsIn([
    'CHOREOGRAPHER',
    'DRILL_DESIGNER',
    'ARRANGER',
    'VISUAL_DESIGNER',
    'COSTUME',
    'FLAG_DESIGN',
    'FLAG_PRODUCTION',
    'PROPS',
    'EQUIPMENT',
    'SECTION_COACH',
    'PRODUCER',
    'MEDIA',
    'OTHER',
  ])
  role!:
    | 'CHOREOGRAPHER'
    | 'DRILL_DESIGNER'
    | 'ARRANGER'
    | 'VISUAL_DESIGNER'
    | 'COSTUME'
    | 'FLAG_DESIGN'
    | 'FLAG_PRODUCTION'
    | 'PROPS'
    | 'EQUIPMENT'
    | 'SECTION_COACH'
    | 'PRODUCER'
    | 'MEDIA'
    | 'OTHER';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  roleNote?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sectionCode?: string;
}

export class CreditPatchDto extends PartialType(CreditInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class CreditDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  showId!: string;
  @ApiProperty({ enum: ['PERSON', 'ORG', 'NAME_ONLY'] })
  subjectType!: 'PERSON' | 'ORG' | 'NAME_ONLY';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  subjectId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  nameText?: string;
  @ApiProperty({
    enum: [
      'CHOREOGRAPHER',
      'DRILL_DESIGNER',
      'ARRANGER',
      'VISUAL_DESIGNER',
      'COSTUME',
      'FLAG_DESIGN',
      'FLAG_PRODUCTION',
      'PROPS',
      'EQUIPMENT',
      'SECTION_COACH',
      'PRODUCER',
      'MEDIA',
      'OTHER',
    ],
  })
  role!:
    | 'CHOREOGRAPHER'
    | 'DRILL_DESIGNER'
    | 'ARRANGER'
    | 'VISUAL_DESIGNER'
    | 'COSTUME'
    | 'FLAG_DESIGN'
    | 'FLAG_PRODUCTION'
    | 'PROPS'
    | 'EQUIPMENT'
    | 'SECTION_COACH'
    | 'PRODUCER'
    | 'MEDIA'
    | 'OTHER';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  roleNote?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  sectionCode?: string;
  @ApiProperty({ enum: ['INVITED', 'CONFIRMED', 'DISPUTED', 'REJECTED'] })
  status!: 'INVITED' | 'CONFIRMED' | 'DISPUTED' | 'REJECTED';
  @ApiProperty({ enum: ['TEAM', 'SUBJECT', 'ADMIN', 'DEAL'] })
  initiatedBy!: 'TEAM' | 'SUBJECT' | 'ADMIN' | 'DEAL';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  dealId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  confirmedAt?: string;
}

export class MyCreditShowDto {
  @ApiProperty() id!: string;
  @ApiProperty({ description: '节目公开路径标识，当前使用节目 id' }) slug!: string;
  @ApiProperty() title!: string;
  @ApiProperty() teamName!: string;
  @ApiProperty({ type: 'integer', nullable: true }) seasonYear!: number | null;
  @ApiProperty({ description: '节目、乐团与赛季均可公开读取时为 true' }) public!: boolean;
}
export class MyCreditDto extends CreditDto {
  @ApiProperty({
    type: MyCreditShowDto,
    nullable: true,
    description: '仅关联节目已不存在时为 null',
  })
  show!: MyCreditShowDto | null;
}

export class MusicPieceInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  composer?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  arranger?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  publisher?: string;
  @ApiProperty({ enum: ['PUBLIC_DOMAIN', 'ORIGINAL', 'LICENSED', 'UNKNOWN'] })
  @IsIn(['PUBLIC_DOMAIN', 'ORIGINAL', 'LICENSED', 'UNKNOWN'])
  rightsStatus!: 'PUBLIC_DOMAIN' | 'ORIGINAL' | 'LICENSED' | 'UNKNOWN';
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  note?: string;
}

export class MusicPiecePatchDto extends PartialType(MusicPieceInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class MusicPieceDto extends PlanRecordDto {
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED', 'HIDDEN', 'MERGED'] }) status!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  composer?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  arranger?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  publisher?: string;
  @ApiProperty({ enum: ['PUBLIC_DOMAIN', 'ORIGINAL', 'LICENSED', 'UNKNOWN'] })
  rightsStatus!: 'PUBLIC_DOMAIN' | 'ORIGINAL' | 'LICENSED' | 'UNKNOWN';
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  note?: string;
}

export class MentorshipInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  mentorPersonId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  menteePersonId!: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  sinceYear?: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  note?: string;
}

export class MentorshipPatchDto extends PartialType(MentorshipInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class MentorshipDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  mentorPersonId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  menteePersonId!: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  sinceYear?: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  note?: string;
  @ApiProperty({ enum: ['PENDING', 'CONFIRMED', 'REJECTED'] })
  status!: 'PENDING' | 'CONFIRMED' | 'REJECTED';
  @ApiProperty({ type: 'string', maxLength: 64 })
  initiatedBy!: string;
}

export class FollowInputDto {
  @ApiProperty({ enum: ['TEAM', 'SHOW', 'PERSON', 'ORG', 'GEAR', 'SPACE', 'POST', 'EVENT'] })
  @IsIn(['TEAM', 'SHOW', 'PERSON', 'ORG', 'GEAR', 'SPACE', 'POST', 'EVENT'])
  targetType!: 'TEAM' | 'SHOW' | 'PERSON' | 'ORG' | 'GEAR' | 'SPACE' | 'POST' | 'EVENT';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiProperty({ enum: ['INSTANT', 'DIGEST'] })
  @IsIn(['INSTANT', 'DIGEST'])
  level!: 'INSTANT' | 'DIGEST';
}

export class FollowPatchDto extends PartialType(FollowInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class FollowDto extends PlanRecordDto {
  @ApiProperty({ enum: ['TEAM', 'SHOW', 'PERSON', 'ORG', 'GEAR', 'SPACE', 'POST', 'EVENT'] })
  targetType!: 'TEAM' | 'SHOW' | 'PERSON' | 'ORG' | 'GEAR' | 'SPACE' | 'POST' | 'EVENT';
  @ApiProperty({ type: 'string', maxLength: 64 })
  targetId!: string;
  @ApiProperty({ enum: ['INSTANT', 'DIGEST'] })
  level!: 'INSTANT' | 'DIGEST';
}

export class FollowDeleteInputDto {
  @ApiProperty({ enum: ['TEAM', 'SHOW', 'PERSON', 'ORG', 'GEAR', 'SPACE', 'POST', 'EVENT'] })
  @IsIn(['TEAM', 'SHOW', 'PERSON', 'ORG', 'GEAR', 'SPACE', 'POST', 'EVENT'])
  targetType!: 'TEAM' | 'SHOW' | 'PERSON' | 'ORG' | 'GEAR' | 'SPACE' | 'POST' | 'EVENT';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
}

export class VerifyResultDto {
  @ApiProperty({ type: 'boolean' })
  valid!: boolean;
  @ApiProperty({ type: 'string', maxLength: 200 })
  targetType!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  targetId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  displayName?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  issuedAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  revokedAt?: string;
  @ApiProperty({ enum: ['ACTIVE', 'REVOKED', 'UNAVAILABLE'] })
  status!: 'ACTIVE' | 'REVOKED' | 'UNAVAILABLE';
  @ApiPropertyOptional() source?: string;
  @ApiPropertyOptional() sourcePath?: string;
}

export class ShareCardInputDto {
  @ApiProperty({
    enum: [
      'TEAM',
      'SHOW',
      'PERSON',
      'ORG',
      'GEAR',
      'POST',
      'ANNUAL_REVIEW',
      'CERTIFICATE',
      'CREDIT',
      'PARTICIPATION_CARD',
    ],
  })
  @IsIn([
    'TEAM',
    'SHOW',
    'PERSON',
    'ORG',
    'GEAR',
    'POST',
    'ANNUAL_REVIEW',
    'CERTIFICATE',
    'CREDIT',
    'PARTICIPATION_CARD',
  ])
  targetType!:
    | 'TEAM'
    | 'SHOW'
    | 'PERSON'
    | 'ORG'
    | 'GEAR'
    | 'POST'
    | 'ANNUAL_REVIEW'
    | 'CERTIFICATE'
    | 'CREDIT'
    | 'PARTICIPATION_CARD';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiProperty({
    enum: ['ARCHIVE', 'PARTICIPATION'],
    description:
      'PARTICIPATION_CARD 的 targetId 为已发布 EventResult.id；PARTICIPATION 模板只用于该类型。ANNUAL_REVIEW 仅支持已发布年鉴中的 TEAM 回顾，不公开个人私密回顾。',
  })
  @IsString()
  @IsIn(['ARCHIVE', 'PARTICIPATION'])
  template!: string;
}

export class ShareCardDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: () => PlanFileDto })
  file!: PlanFileDto;
  @ApiProperty({ type: 'string', maxLength: 200 })
  sourceCode!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  verifyCode?: string;
  @ApiProperty({ format: 'uri' }) shareUrl!: string;
}

export class ShareCardAdminDto extends ShareCardDto {
  @ApiProperty() targetType!: string;
  @ApiProperty() targetId!: string;
  @ApiProperty() template!: string;
  @ApiProperty() createdBy!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
  @ApiProperty() status!: string;
}

export class ShareTargetDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
}

export class VerifyCodeAdminDto extends PlanRecordDto {
  @ApiProperty() code!: string;
  @ApiProperty() targetType!: string;
  @ApiProperty() targetId!: string;
  @ApiPropertyOptional() issuedTo?: string;
  @ApiProperty() status!: string;
  @ApiPropertyOptional() reason?: string;
}

export class ResumeItemDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  kind!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  year!: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  subjectId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  verifyCode?: string;
}

export class PersonResumeDto {
  @ApiProperty({ type: () => PersonDto })
  person!: PersonDto;
  @ApiProperty({ type: () => ResumeItemDto, isArray: true })
  items!: ResumeItemDto[];
}

export class AnnualReviewDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) version!: number;
  @ApiPropertyOptional({ maxLength: 240 }) caption?: string;
  @ApiPropertyOptional({ type: () => PlanFileDto }) cover?: PlanFileDto;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ enum: ['USER', 'TEAM', 'PERSON', 'ORG'] })
  subjectType!: 'USER' | 'TEAM' | 'PERSON' | 'ORG';
  @ApiProperty({ type: 'string', maxLength: 64 })
  subjectId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  year!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: () => PlanMetricValueDto, isArray: true })
  metrics!: PlanMetricValueDto[];
  @ApiProperty({ type: () => ResumeItemDto, isArray: true })
  highlights!: ResumeItemDto[];
  @ApiPropertyOptional({ type: () => PlanFileDto })
  shareFile?: PlanFileDto;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  generatedAt!: string;
}

export class AnnualReadQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional({ maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  declare lang?: string;
}

export class YearbookEntryDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() href!: string;
  @ApiPropertyOptional() teamId?: string;
  @ApiPropertyOptional() eventId?: string;
  @ApiPropertyOptional() showId?: string;
  @ApiPropertyOptional({ type: 'integer', minimum: 1 }) place?: number;
  @ApiPropertyOptional({ type: 'number' }) score?: number;
  @ApiPropertyOptional() award?: string;
  @ApiPropertyOptional({ format: 'date-time' }) startAt?: string;
  @ApiPropertyOptional({ type: () => PlanFileDto }) cover?: PlanFileDto;
}

export class YearbookDto {
  @ApiPropertyOptional({ type: SponsorDto, nullable: true }) sponsor?: SponsorDto | null;
  @ApiProperty({ type: 'integer', minimum: 0 }) version!: number;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] }) status!: 'DRAFT' | 'PUBLISHED';
  @ApiProperty({ type: () => PlanMetricValueDto, isArray: true }) metrics!: PlanMetricValueDto[];
  @ApiProperty({ type: () => YearbookEntryDto, isArray: true }) events!: YearbookEntryDto[];
  @ApiProperty({ type: () => YearbookEntryDto, isArray: true }) shows!: YearbookEntryDto[];
  @ApiProperty({ type: () => YearbookEntryDto, isArray: true }) teams!: YearbookEntryDto[];
  @ApiProperty({ type: () => YearbookEntryDto, isArray: true }) results!: YearbookEntryDto[];
  @ApiProperty({ type: 'integer', minimum: 0 })
  year!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: () => AnnualReviewDto, isArray: true })
  reviews!: AnnualReviewDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  publishedAt?: string;
}

export class YearbookTeamPatchDto {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
  @ApiPropertyOptional({ type: String, maxLength: 240, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(240)
  caption?: string | null;
  @ApiPropertyOptional({ type: String, maxLength: 26, nullable: true })
  @IsOptional()
  @IsString()
  @MaxLength(26)
  coverFileId?: string | null;
}

export class EntityMergeInputDto {
  @ApiProperty({ enum: ['TEAM', 'PERSON', 'SHOW', 'ORG', 'GEAR', 'MUSIC'] })
  @IsIn(['TEAM', 'PERSON', 'SHOW', 'ORG', 'GEAR', 'MUSIC'])
  entityType!: 'TEAM' | 'PERSON' | 'SHOW' | 'ORG' | 'GEAR' | 'MUSIC';
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  sourceIds!: string[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  reason!: string;
}

export class CompletenessDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  entityType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  entityId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  score!: number;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  missingFields!: string[];
}

export class BackfillSettingInputDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  yearFrom!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  yearTo!: number;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  eventSlugs!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  note?: string;
}

export class BackfillSettingPatchDto extends PartialType(BackfillSettingInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class BackfillSettingDto extends PlanRecordDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  yearFrom!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  yearTo!: number;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  eventSlugs!: string[];
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  note?: string;
}

export class BackfillInputDto {
  @ApiProperty({ enum: ['EVENTS', 'RESULTS', 'SHOWS', 'CREDITS', 'TEAMS'] })
  @IsIn(['EVENTS', 'RESULTS', 'SHOWS', 'CREDITS', 'TEAMS'])
  kind!: 'EVENTS' | 'RESULTS' | 'SHOWS' | 'CREDITS' | 'TEAMS';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  fileId!: string;
}

export class BackfillRowDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  row!: number;
  @ApiProperty({ enum: ['CREATE', 'LINK', 'SKIP', 'ERROR'] })
  action!: 'CREATE' | 'LINK' | 'SKIP' | 'ERROR';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  entityId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  summary!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  errors!: string[];
}

export class BackfillBatchDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  kind!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  fileId!: string;
  @ApiProperty({ enum: ['UPLOADED', 'PREVIEWED', 'COMMITTED', 'FAILED'] })
  status!: 'UPLOADED' | 'PREVIEWED' | 'COMMITTED' | 'FAILED';
  @ApiProperty({ type: () => BackfillRowDto, isArray: true })
  rows!: BackfillRowDto[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  createdBy!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  createdAt!: string;
}

export class DisclosureTargetDto extends PlanTargetDto {
  @ApiProperty({ enum: ['ORG', 'GEAR', 'EVENT', 'PRODUCT'] })
  @IsIn(['ORG', 'GEAR', 'EVENT', 'PRODUCT'])
  declare targetType: string;
}

export class DisclosureInputDto {
  @ApiProperty({
    enum: [
      'AGENT',
      'DISTRIBUTOR',
      'CO_ORGANIZER',
      'SPONSOR',
      'SELF_OPERATED',
      'INVESTMENT',
      'EMPLOYMENT',
      'OTHER',
    ],
  })
  @IsIn([
    'AGENT',
    'DISTRIBUTOR',
    'CO_ORGANIZER',
    'SPONSOR',
    'SELF_OPERATED',
    'INVESTMENT',
    'EMPLOYMENT',
    'OTHER',
  ])
  relationType!:
    | 'AGENT'
    | 'DISTRIBUTOR'
    | 'CO_ORGANIZER'
    | 'SPONSOR'
    | 'SELF_OPERATED'
    | 'INVESTMENT'
    | 'EMPLOYMENT'
    | 'OTHER';
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  statement!: Record<string, string>;
  @ApiProperty({ type: () => DisclosureTargetDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => DisclosureTargetDto)
  targets!: DisclosureTargetDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsOptional()
  @IsDateString()
  startsAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsOptional()
  @IsDateString()
  endsAt?: string;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  public!: boolean;
}

export class DisclosurePatchDto extends PartialType(DisclosureInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class DisclosureDto extends PlanRecordDto {
  @ApiProperty({
    enum: [
      'AGENT',
      'DISTRIBUTOR',
      'CO_ORGANIZER',
      'SPONSOR',
      'SELF_OPERATED',
      'INVESTMENT',
      'EMPLOYMENT',
      'OTHER',
    ],
  })
  relationType!:
    | 'AGENT'
    | 'DISTRIBUTOR'
    | 'CO_ORGANIZER'
    | 'SPONSOR'
    | 'SELF_OPERATED'
    | 'INVESTMENT'
    | 'EMPLOYMENT'
    | 'OTHER';
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  statement!: Record<string, string>;
  @ApiProperty({ type: () => DisclosureTargetDto, isArray: true })
  targets!: DisclosureTargetDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  startsAt?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  endsAt?: string;
  @ApiProperty({ type: 'boolean' })
  public!: boolean;
}

export class SeedEntryInputDto {
  @ApiPropertyOptional({
    enum: ['CANDIDATE', 'INVITED', 'JOINED', 'DECLINED', 'PAUSED'],
    default: 'CANDIDATE',
  })
  @IsOptional()
  @IsIn(['CANDIDATE', 'INVITED', 'JOINED', 'DECLINED', 'PAUSED'])
  status?: 'CANDIDATE' | 'INVITED' | 'JOINED' | 'DECLINED' | 'PAUSED';
  @ApiProperty({ enum: ['EXPERT', 'TEACHER', 'ORG', 'TEAM'] })
  @IsIn(['EXPERT', 'TEACHER', 'ORG', 'TEAM'])
  program!: 'EXPERT' | 'TEACHER' | 'ORG' | 'TEAM';
  @ApiProperty({ enum: ['EXPERT', 'PERSON', 'ORG', 'TEAM'] })
  @IsIn(['EXPERT', 'PERSON', 'ORG', 'TEAM'])
  targetType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  targetId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  contactNote?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  owner?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  benefits?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  obligations?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsOptional()
  @IsDateString()
  followUpAt?: string;
}

export class SeedEntryPatchDto extends PartialType(SeedEntryInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class SeedEntryDto extends PlanRecordDto {
  @ApiProperty({ enum: ['EXPERT', 'TEACHER', 'ORG', 'TEAM'] })
  program!: 'EXPERT' | 'TEACHER' | 'ORG' | 'TEAM';
  @ApiProperty({ type: 'string', maxLength: 200 })
  targetType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  targetId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  contactNote?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  owner?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  benefits?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  obligations?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  followUpAt?: string;
  @ApiProperty({ enum: ['CANDIDATE', 'INVITED', 'JOINED', 'DECLINED', 'PAUSED'] })
  status!: 'CANDIDATE' | 'INVITED' | 'JOINED' | 'DECLINED' | 'PAUSED';
}

export class AnnualReviewGenerateDto {
  @ApiProperty({ enum: ['USER', 'TEAM', 'PERSON', 'ORG'] })
  @IsIn(['USER', 'TEAM', 'PERSON', 'ORG'])
  subjectType!: 'USER' | 'TEAM' | 'PERSON' | 'ORG';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  subjectId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  year!: number;
}

export class PersonSelfPatchDto extends OmitType(PartialType(PersonInputDto), [
  'isMinor',
] as const) {
  @ApiProperty({ type: 'integer', minimum: 0, description: '首次创建传 0，更新传当前版本。' })
  @IsInt()
  @Min(0)
  version!: number;
}
export class ShowMusicInputDto {
  @ApiProperty({ type: String }) @IsString() @MaxLength(26) musicId!: string;
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(26)
  arrangedByPersonId?: string;
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  arrangedByText?: string;
  @ApiPropertyOptional({ type: String })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  licenseNote?: string;
  @ApiPropertyOptional({ type: Number, default: 0 }) @IsOptional() @IsInt() sort?: number;
}
export class ShowMusicDto extends PlanRecordDto {
  @ApiProperty({ type: String }) showId!: string;
  @ApiProperty({ type: () => MusicPieceDto }) music!: MusicPieceDto;
  @ApiPropertyOptional({ type: String }) arrangedByPersonId?: string;
  @ApiPropertyOptional({ type: String }) arrangedByText?: string;
  @ApiPropertyOptional({ type: String }) licenseNote?: string;
  @ApiProperty({ type: Number }) sort!: number;
}
export class ShowLinksDto {
  @ApiProperty({ type: String, isArray: true }) workIds!: string[];
  @ApiProperty({ type: String, isArray: true }) resultIds!: string[];
  @ApiProperty({ type: () => ShowMusicDto, isArray: true }) music!: ShowMusicDto[];
}

export class ShowMusicRemoveDto extends PickType(ShowMusicInputDto, ['musicId'] as const) {}

export class ShareTargetQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['TEAM', 'SHOW', 'PERSON', 'ORG', 'CREDIT', 'PARTICIPATION_CARD'] })
  @IsOptional()
  @IsIn(['TEAM', 'SHOW', 'PERSON', 'ORG', 'CREDIT', 'PARTICIPATION_CARD'])
  targetType?: string;
}

export class DisclosurePublicTargetDto extends DisclosureTargetDto {
  @ApiProperty() name!: string;
  @ApiProperty({ description: '对象当前公开详情页使用的 slug，合并后指向保留对象' }) slug!: string;
}
export class DisclosurePublicDto extends OmitType(DisclosureDto, [
  'statement',
  'targets',
] as const) {
  @ApiProperty() statement!: string;
  @ApiProperty({ type: DisclosurePublicTargetDto, isArray: true })
  targets!: DisclosurePublicTargetDto[];
}
