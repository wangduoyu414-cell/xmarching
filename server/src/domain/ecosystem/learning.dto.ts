import { SponsorDto } from './sponsors.dto';
import { ImageDto } from '../auth/user-response.dto';
import { IsObject } from 'class-validator';
import { TIMELINE_SCHEMA } from '../courses/timeline';
import { IsDefined } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsBoolean,
  IsInt,
  IsNumber,
  Min,
  Max,
  IsString,
  MaxLength,
  IsDateString,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  ArrayUnique,
  Matches,
  IsOptional,
} from 'class-validator';
import { PlanRecordDto, PolicyObjectFieldDto } from './shared.dto';

export class LessonCourseDto {
  @ApiProperty() slug!: string;
  @ApiProperty() title!: string;
}
export class LearnLessonDto {
  @ApiProperty({ type: LessonCourseDto }) course!: LessonCourseDto;
  @ApiProperty() summary!: string;
  @ApiProperty({ type: [String] }) tips!: string[];
  @ApiProperty({ type: [String] }) mistakes!: string[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  courseId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  stageId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ enum: ['VIDEO', 'AVATAR_3D', 'DRILL_3D', 'LIVE_REPLAY', 'QUIZ'] })
  kind!: 'VIDEO' | 'AVATAR_3D' | 'DRILL_3D' | 'LIVE_REPLAY' | 'QUIZ';
  @ApiProperty({ type: 'integer', minimum: 0 })
  durationSec!: number;
  @ApiProperty({ type: 'boolean' })
  freePreview!: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  timelineId?: string;
  @ApiProperty({ type: 'boolean' })
  accessAllowed!: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  accessReason?: string;
}

export class TimelineCueDto {
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  atMs!: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  durationMs?: number;
  @ApiProperty({ enum: ['VIDEO', 'POSE', 'DRILL', 'AUDIO', 'TEXT', 'QUIZ'] })
  @IsIn(['VIDEO', 'POSE', 'DRILL', 'AUDIO', 'TEXT', 'QUIZ'])
  kind!: 'VIDEO' | 'POSE' | 'DRILL' | 'AUDIO' | 'TEXT' | 'QUIZ';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  label?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  fileId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  set?: string;
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  count?: number;
  @ApiPropertyOptional({ type: () => PolicyObjectFieldDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PolicyObjectFieldDto)
  payload?: PolicyObjectFieldDto[];
}

export class LessonTimelineInputDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    allOf: [TIMELINE_SCHEMA],
    nullable: true,
    description: '按拍时间轴：06 附录 B / 07 §6.6；最大 1 MiB。cues 可为空数组。',
  })
  @IsOptional()
  @IsObject()
  data?: Record<string, unknown> | null;

  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  lessonId!: string;
  @ApiProperty({ enum: ['XM_TIMELINE_V1'] })
  @IsIn(['XM_TIMELINE_V1'])
  format!: 'XM_TIMELINE_V1';
  @ApiProperty({ type: () => TimelineCueDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => TimelineCueDto)
  cues!: TimelineCueDto[];
}

export class LessonTimelinePatchDto extends PartialType(LessonTimelineInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class LessonTimelineDto extends PlanRecordDto {
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    description: 'Workshop only: revision currently available to learners.',
  })
  publishedVersion?: number;
  @ApiPropertyOptional({ type: 'object', additionalProperties: true, allOf: [TIMELINE_SCHEMA] })
  data?: Record<string, unknown>;
  @ApiProperty({ type: 'integer', minimum: 0 }) durationSec!: number;

  @ApiProperty({ type: 'string', maxLength: 64 })
  lessonId!: string;
  @ApiProperty({ enum: ['XM_TIMELINE_V1'] })
  format!: 'XM_TIMELINE_V1';
  @ApiProperty({ type: () => TimelineCueDto, isArray: true })
  cues!: TimelineCueDto[];
  @ApiProperty({ type: 'string', maxLength: 200 })
  checksum!: string;
  @ApiProperty({ enum: ['DRAFT', 'PUBLISHED'] })
  status!: 'DRAFT' | 'PUBLISHED';
}

export class CheckInInputDto {
  @ApiPropertyOptional({ description: '仅自主打卡可关联本人的演奏视频，同日同范围可追加。' })
  @IsOptional()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/)
  practiceVideoId?: string;
  @ApiPropertyOptional({
    type: String,
    format: 'date',
    description: '北京时间日期；省略为今天，补卡受配置期限限制',
  })
  @IsOptional()
  @IsDateString()
  date?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  lessonId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  challengeId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  teamId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  sectionCode?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  campId?: string;
  @ApiProperty({ enum: ['FOLLOW_ALONG', 'VIDEO', 'AUDIO', 'LIVE', 'MANUAL'] })
  @IsIn(['FOLLOW_ALONG', 'VIDEO', 'AUDIO', 'LIVE', 'MANUAL'])
  method!: 'FOLLOW_ALONG' | 'VIDEO' | 'AUDIO' | 'LIVE' | 'MANUAL';
  @ApiProperty({ type: 'number', minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  completion!: number;
}

export class CheckInDto {
  @ApiPropertyOptional({ type: [String], description: '仅本人打卡记录返回，按上传时间倒序。' })
  practiceVideoIds?: string[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  userId?: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  date!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  lessonId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  teamId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  method!: string;
  @ApiProperty({ type: 'number', minimum: 0 })
  completion!: number;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  stampCodes!: string[];
  @ApiPropertyOptional() sectionCode?: string;
  @ApiPropertyOptional() campId?: string;
  @ApiPropertyOptional() challengeId?: string;
  @ApiPropertyOptional() displayName?: string;
  @ApiProperty({ enum: ['LESSON_PROGRESS', 'SELF_REPORTED', 'LIVE_ATTENDANCE'] }) proof!: string;
}

export class CheckInDotDto {
  @ApiProperty() id!: string;
  @ApiPropertyOptional() displayName?: string;
}
export class CheckInWallDto {
  @ApiProperty({ type: [CheckInDotDto], description: '匿名点位；昵称按名册策略返回，不含学习明细' })
  points!: CheckInDotDto[];
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  date!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  scopeType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  scopeId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  expected!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  checkedIn!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  leaveCount!: number;
  @ApiProperty({ type: () => CheckInDto, isArray: true })
  entries!: CheckInDto[];
}

export class StampDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) art!: ImageDto | null;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  awardedAt!: string;
}

export class LeaveRequestInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  @IsDateString()
  from!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  @IsDateString()
  to!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  reason!: string;
}

export class LeaveRequestPatchDto extends PartialType(LeaveRequestInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class LeaveRequestDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: String }) teamName?: string;
  @ApiPropertyOptional({ type: String }) userName?: string;
  @ApiPropertyOptional({ maxLength: 500 }) reviewReason?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  teamId!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  from!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date' })
  to!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  reason!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  approvedBy?: string;
  @ApiProperty({ enum: ['PENDING', 'APPROVED', 'REJECTED'] })
  status!: 'PENDING' | 'APPROVED' | 'REJECTED';
}

export class HomeworkPracticeTargetDto {
  @ApiProperty({ maxLength: 200 }) @IsString() @MaxLength(200) set!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100000 })
  @IsInt()
  @Min(1)
  @Max(100000)
  fromCount!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100000 })
  @IsInt()
  @Min(1)
  @Max(100000)
  toCount!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100000 })
  @IsInt()
  @Min(1)
  @Max(100000)
  targetCount!: number;
  @ApiPropertyOptional({ minimum: 20, maximum: 300 })
  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(300)
  bpm?: number;
}

export class HomeworkMissingStudentDto {
  @ApiProperty() userId!: string;
  @ApiProperty() userName!: string;
}

export class HomeworkOfflineStudentDto extends HomeworkMissingStudentDto {
  @ApiPropertyOptional({ format: 'date-time' }) confirmedAt?: string;
}

export const RECORDING_CONSENT_STATES = [
  'REQUIRED',
  'PENDING',
  'APPROVED',
  'OFFLINE',
  'OFFLINE_DONE',
] as const;

export class HomeworkTimingDto {
  @ApiProperty({ type: 'integer', minimum: 0, description: '该段第 1 拍在本次素材中的毫秒位置。' })
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  firstBeatMs!: number;
  @ApiProperty({ minimum: 20, maximum: 300 })
  @IsNumber()
  @Min(20)
  @Max(300)
  bpm!: number;
}

export class HomeworkAlignmentDto {
  @ApiProperty({ enum: ['MANUAL', 'BEAT'] })
  @IsIn(['MANUAL', 'BEAT'])
  mode!: 'MANUAL' | 'BEAT';
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  currentMs!: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  originalMs?: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(Number.MAX_SAFE_INTEGER)
  firstBeatMs?: number;
  @ApiPropertyOptional({ minimum: 20, maximum: 300 })
  @IsOptional()
  @IsNumber()
  @Min(20)
  @Max(300)
  bpm?: number;
}

export const HOMEWORK_OUTCOMES = ['IMPROVED', 'NEEDS_PRACTICE', 'UNDETERMINED'] as const;
export const HOMEWORK_FOLLOW_UP = ['SECTION', 'IN_PERSON', 'DONE'] as const;

export class HomeworkInputDto {
  @ApiPropertyOptional({
    description:
      'Revision from the audience preview. The selected scope must still contain the same learners.',
    pattern: '^[a-f0-9]{64}$',
  })
  @IsOptional()
  @Matches(/^[a-f0-9]{64}$/)
  audienceRevision?: string;
  @ApiPropertyOptional({ pattern: '^[a-f0-9]{64}$' })
  @IsOptional()
  @Matches(/^[a-f0-9]{64}$/)
  lessonRevision?: string;
  @ApiPropertyOptional({ type: [String], maxItems: 6, uniqueItems: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(6)
  @ArrayUnique()
  @Matches(/^[0-9A-HJKMNP-TV-Z]{26}$/, { each: true })
  imageFileIds?: string[];
  @ApiPropertyOptional({
    description: 'Require assignment-specific permission for minors to submit audio/video.',
  })
  @IsOptional()
  @IsBoolean()
  requiresRecordingConsent?: boolean;
  @ApiPropertyOptional({ type: HomeworkPracticeTargetDto })
  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => HomeworkPracticeTargetDto)
  practiceTarget?: HomeworkPracticeTargetDto;
  @ApiPropertyOptional({
    description: 'SECTION uses the team ID as scopeId and this section code.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sectionCode?: string;
  @ApiProperty({ enum: ['TEAM', 'SECTION', 'CAMP'] })
  @IsIn(['TEAM', 'SECTION', 'CAMP'])
  scopeType!: 'TEAM' | 'SECTION' | 'CAMP';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  scopeId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  lessonId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  instructions!: string;
  @ApiProperty({ enum: ['VIDEO', 'AUDIO', 'CHECKIN'] })
  @IsIn(['VIDEO', 'AUDIO', 'CHECKIN'])
  kind!: 'VIDEO' | 'AUDIO' | 'CHECKIN';
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  dueAt!: string;
}

export class HomeworkPatchDto extends PartialType(
  OmitType(HomeworkInputDto, ['imageFileIds', 'lessonRevision'] as const),
) {
  @ApiPropertyOptional({ enum: ['OPEN', 'CLOSED'] })
  @IsOptional()
  @IsIn(['OPEN', 'CLOSED'])
  status?: 'OPEN' | 'CLOSED';
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class HomeworkLessonDto {
  @ApiPropertyOptional({ format: 'date-time' }) passedAt?: string;
  @ApiPropertyOptional() accessAllowed?: boolean;
  @ApiPropertyOptional() targetAvailable?: boolean;
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() courseSlug!: string;
}
export class HomeworkCheckInDto {
  @ApiProperty() id!: string;
  @ApiProperty({ format: 'date' }) date!: string;
}
export class HomeworkDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: [String], description: '仅作业详情返回，图片链接 5 分钟内有效。' })
  imageUrls?: string[];
  @ApiPropertyOptional({ type: HomeworkCheckInDto }) eligibleCheckIn?: HomeworkCheckInDto;
  @ApiPropertyOptional() requiresRecordingConsent?: boolean;
  @ApiPropertyOptional({ enum: RECORDING_CONSENT_STATES })
  recordingConsent?: (typeof RECORDING_CONSENT_STATES)[number];
  @ApiPropertyOptional({ type: [HomeworkOfflineStudentDto] })
  offlineStudents?: HomeworkOfflineStudentDto[];
  @ApiPropertyOptional({ type: HomeworkPracticeTargetDto })
  practiceTarget?: HomeworkPracticeTargetDto;
  @ApiPropertyOptional({ type: [HomeworkMissingStudentDto] })
  missingStudents?: HomeworkMissingStudentDto[];
  @ApiPropertyOptional({ type: 'integer' }) retentionDays?: number;
  @ApiPropertyOptional() viewers?: string;
  @ApiPropertyOptional() mediaEnabled?: boolean;
  @ApiPropertyOptional() submissionExpired?: boolean;
  @ApiPropertyOptional() campId?: string;
  @ApiPropertyOptional() campTitle?: string;
  @ApiPropertyOptional() sectionCode?: string;
  @ApiPropertyOptional() teamId?: string;
  @ApiPropertyOptional({ type: String }) teamName?: string;
  @ApiProperty({ type: HomeworkLessonDto, nullable: true }) lesson!: HomeworkLessonDto | null;
  @ApiPropertyOptional() submissionId?: string;
  @ApiPropertyOptional({ enum: ['SUBMITTED', 'GRADED', 'RETURNED'] }) submissionStatus?: string;
  @ApiProperty({ enum: ['TEAM', 'SECTION', 'CAMP'] })
  scopeType!: 'TEAM' | 'SECTION' | 'CAMP';
  @ApiProperty({ type: 'string', maxLength: 64 })
  scopeId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  lessonId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  instructions!: string;
  @ApiProperty({ enum: ['VIDEO', 'AUDIO', 'CHECKIN'] })
  kind!: 'VIDEO' | 'AUDIO' | 'CHECKIN';
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  dueAt!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  createdBy!: string;
  @ApiProperty({ enum: ['OPEN', 'CLOSED'] })
  status!: 'OPEN' | 'CLOSED';
}

export class HomeworkSubmissionInputDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  fileId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  checkInId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  note?: string;
}

export class HomeworkSubmissionDto {
  @ApiPropertyOptional({ type: Boolean, description: '学堂提交详情中当前账号是否具备点评资格。' })
  canReview?: boolean;
  @ApiPropertyOptional({ format: 'date-time' }) lessonPassedAt?: string;
  @ApiPropertyOptional({ type: 'integer' }) lessonTimelineVersion?: number;
  @ApiPropertyOptional({ enum: ['TEAM', 'SECTION', 'CAMP'] }) scopeType?: string;
  @ApiPropertyOptional() scopeId?: string;
  @ApiPropertyOptional() sectionCode?: string;
  @ApiPropertyOptional() primaryCommentId?: string;
  @ApiPropertyOptional({ type: HomeworkTimingDto }) originalTiming?: HomeworkTimingDto;
  @ApiPropertyOptional({ enum: [...HOMEWORK_OUTCOMES] })
  outcome?: (typeof HOMEWORK_OUTCOMES)[number];
  @ApiPropertyOptional({ enum: [...HOMEWORK_FOLLOW_UP] })
  followUp?: (typeof HOMEWORK_FOLLOW_UP)[number];
  @ApiPropertyOptional({ format: 'date-time' }) recheckedAt?: string;
  @ApiPropertyOptional({ format: 'date-time' }) resolvedAt?: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2 }) attempt!: number;
  @ApiPropertyOptional() previousSubmissionId?: string;
  @ApiPropertyOptional() returnReason?: string;
  @ApiPropertyOptional() homeworkTitle?: string;
  @ApiProperty({ type: 'integer', minimum: 1 }) version!: number;
  @ApiPropertyOptional() userName?: string;
  @ApiPropertyOptional() checkInId?: string;
  @ApiPropertyOptional() note?: string;
  @ApiProperty({
    enum: ['NONE', 'PENDING', 'IMPORTING', 'UNKNOWN', 'TRANSCODING', 'READY', 'FAILED', 'EXPIRED'],
  })
  mediaStatus!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  homeworkId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  fileId?: string;
  @ApiProperty({ enum: ['SUBMITTED', 'GRADED', 'RETURNED'] })
  status!: 'SUBMITTED' | 'GRADED' | 'RETURNED';
  @ApiPropertyOptional({ type: 'number', minimum: 0, maximum: 100 })
  grade?: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  feedback?: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  retainUntil!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  submittedAt!: string;
}

export class HomeworkGradeInputDto {
  @ApiProperty({ type: 'number', minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  grade!: number;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  feedback!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  version!: number;
}

export class CampInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  sectionCode!: string;
  @ApiProperty({ enum: ['L1', 'L2', 'L3', 'L4'] })
  @IsIn(['L1', 'L2', 'L3', 'L4'])
  level!: 'L1' | 'L2' | 'L3' | 'L4';
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  term!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  headTeacherId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  capacity!: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  spaceId?: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  startAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  endAt!: string;
}

export class CampPatchDto extends PartialType(CampInputDto) {
  @ApiPropertyOptional({ enum: ['DRAFT', 'OPEN', 'FULL', 'CLOSED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'OPEN', 'FULL', 'CLOSED'])
  status?: 'DRAFT' | 'OPEN' | 'FULL' | 'CLOSED';
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class CampDto extends PlanRecordDto {
  @ApiProperty() headTeacherName!: string;
  @ApiProperty({ minimum: 0 }) enrolledCount!: number;
  @ApiProperty({ minimum: 0 }) remaining!: number;
  @ApiPropertyOptional({ enum: ['ENROLLED', 'CANCELLED', 'COMPLETED'] }) enrollmentStatus?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  sectionCode!: string;
  @ApiProperty({ enum: ['L1', 'L2', 'L3', 'L4'] })
  level!: 'L1' | 'L2' | 'L3' | 'L4';
  @ApiProperty({ type: 'string', maxLength: 200 })
  term!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  headTeacherId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  capacity!: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  spaceId?: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  startAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  endAt!: string;
  @ApiProperty({ enum: ['DRAFT', 'OPEN', 'FULL', 'CLOSED'] })
  status!: 'DRAFT' | 'OPEN' | 'FULL' | 'CLOSED';
}

export class CampEnrollmentDto extends PlanRecordDto {
  @ApiProperty() campTitle!: string;
  @ApiProperty() userName!: string;
  @ApiProperty({ format: 'date-time' }) joinedAt!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  campId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ enum: ['ENROLLED', 'CANCELLED', 'COMPLETED'] })
  status!: 'ENROLLED' | 'CANCELLED' | 'COMPLETED';
}

export class ChallengeInputDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 40, maximum: 240, nullable: true })
  @IsOptional()
  @IsInt()
  @Min(40)
  @Max(240)
  bpm?: number | null;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ enum: ['SECTION', 'FESTIVAL', 'CLOUD_BAND'] })
  @IsIn(['SECTION', 'FESTIVAL', 'CLOUD_BAND'])
  kind!: 'SECTION' | 'FESTIVAL' | 'CLOUD_BAND';
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  rules!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  startAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  endAt!: string;
  @ApiProperty({ enum: ['PLATFORM', 'TEAM', 'SECTION', 'CAMP'] })
  @IsIn(['PLATFORM', 'TEAM', 'SECTION', 'CAMP'])
  scopeType!: 'PLATFORM' | 'TEAM' | 'SECTION' | 'CAMP';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) sectionCode?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  scopeId!: string;
}

export class ChallengePatchDto extends PartialType(ChallengeInputDto) {
  @ApiPropertyOptional({ enum: ['DRAFT', 'OPEN', 'CLOSED'] })
  @IsOptional()
  @IsIn(['DRAFT', 'OPEN', 'CLOSED'])
  status?: 'DRAFT' | 'OPEN' | 'CLOSED';
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class ChallengeDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: 'integer', minimum: 40, maximum: 240 }) bpm?: number;
  @ApiPropertyOptional({ type: SponsorDto, nullable: true }) sponsor?: SponsorDto | null;
  @ApiPropertyOptional() sectionCode?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ enum: ['SECTION', 'FESTIVAL', 'CLOUD_BAND'] })
  kind!: 'SECTION' | 'FESTIVAL' | 'CLOUD_BAND';
  @ApiProperty({ type: 'string', maxLength: 20000 })
  rules!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  startAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  endAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  scopeType!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  scopeId!: string;
  @ApiProperty({ enum: ['DRAFT', 'OPEN', 'CLOSED'] })
  status!: 'DRAFT' | 'OPEN' | 'CLOSED';
}

export class AssessmentInputDto {
  @ApiPropertyOptional({
    minimum: 0,
    maximum: 100,
    description: 'Client-reported completion; POSE defaults to score.',
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  completion?: number;

  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  lessonId!: string;
  @ApiProperty({ enum: ['POSE', 'RHYTHM', 'PITCH'] })
  @IsIn(['POSE', 'RHYTHM', 'PITCH'])
  kind!: 'POSE' | 'RHYTHM' | 'PITCH';
  @ApiProperty({ type: 'number', minimum: 0, maximum: 100 })
  @IsNumber()
  @Min(0)
  @Max(100)
  score!: number;
  @ApiProperty({ type: () => PolicyObjectFieldDto, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsDefined()
  @ValidateNested({ each: true })
  @Type(() => PolicyObjectFieldDto)
  metrics!: PolicyObjectFieldDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  rawFileId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  consentId?: string;
}

export class AssessmentDto {
  @ApiProperty({ enum: ['CLIENT_REPORTED'] }) source!: 'CLIENT_REPORTED';
  @ApiProperty({ type: [String] }) checkInIds!: string[];
  @ApiPropertyOptional({ minimum: 0, maximum: 100 }) completion?: number;
  @ApiPropertyOptional({ format: 'date-time' }) rawExpiresAt?: string;

  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  lessonId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  kind!: string;
  @ApiProperty({ type: 'number', minimum: 0 })
  score!: number;
  @ApiProperty({ type: () => PolicyObjectFieldDto, isArray: true })
  metrics!: PolicyObjectFieldDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  rawFileId?: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  createdAt!: string;
}

export class EntitlementDto {
  @ApiProperty() packageId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ enum: ['COURSE', 'STAGE', 'PACKAGE'] })
  resourceType!: 'COURSE' | 'STAGE' | 'PACKAGE';
  @ApiProperty({ type: 'string', maxLength: 64 })
  resourceId!: string;
  @ApiProperty({ enum: ['GROUP', 'REDEEM', 'PURCHASE', 'TRIAL'] })
  source!: 'GROUP' | 'REDEEM' | 'PURCHASE' | 'TRIAL';
  @ApiProperty({ type: 'string', maxLength: 64 })
  sourceId!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  validFrom!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  validTo!: string;
}

export class RedeemInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  code!: string;
}

export class RedeemResultDto {
  @ApiProperty({ type: () => EntitlementDto, isArray: true })
  entitlements!: EntitlementDto[];
  @ApiProperty({ type: 'boolean' })
  alreadyRedeemed!: boolean;
}

export class LearnOrderInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  packageId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  months!: number;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  expectedAmount!: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  guardianConsentId?: string;
}

export class LearnOrderDto {
  @ApiProperty() version!: number;
  @ApiProperty() packageName!: string;
  @ApiProperty() priceHidden!: boolean;
  @ApiPropertyOptional() amountBase?: number;
  @ApiPropertyOptional() groupActivationId?: string;
  @ApiProperty({ format: 'date-time' }) paymentDeadlineAt!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  packageId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  months!: number;
  @ApiPropertyOptional({ type: 'integer', minimum: 0 })
  amount?: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  currency?: string;
  @ApiProperty({ enum: ['PENDING_PAYMENT', 'PAID', 'CANCELLED', 'REFUNDED'] })
  status!: 'PENDING_PAYMENT' | 'PAID' | 'CANCELLED' | 'REFUNDED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  paymentId?: string;
  @ApiProperty({ type: () => EntitlementDto, isArray: true })
  entitlements!: EntitlementDto[];
}

export class GroupActivationInputDto {
  @ApiPropertyOptional({ description: '个人申请必须确认总金额；后台人工授权不收款' })
  @IsOptional()
  @IsInt()
  @Min(0)
  expectedAmount?: number;
  @ApiPropertyOptional({ description: '后台人工授权必填', maxLength: 500 })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
  @ApiProperty({ enum: ['SCHOOL', 'TEAM'] })
  @IsIn(['SCHOOL', 'TEAM'])
  buyerType!: 'SCHOOL' | 'TEAM';
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  buyerId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  packageId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  seats!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  validFrom!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  validTo!: string;
}

export class GroupActivationPatchDto extends PartialType(GroupActivationInputDto) {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'CANCELLED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'CANCELLED'])
  status?: string;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class GroupActivationDto extends PlanRecordDto {
  @ApiProperty() buyerName!: string;
  @ApiProperty() packageName!: string;
  @ApiPropertyOptional() learnOrderId?: string;
  @ApiPropertyOptional() grantReason?: string;
  @ApiProperty({ enum: ['SCHOOL', 'TEAM'] })
  buyerType!: 'SCHOOL' | 'TEAM';
  @ApiProperty({ type: 'string', maxLength: 64 })
  buyerId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  packageId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  seats!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  validFrom!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  validTo!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  usedSeats!: number;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  paymentId?: string;
  @ApiProperty({ enum: ['PENDING_PAYMENT', 'ACTIVE', 'EXPIRED', 'CANCELLED'] })
  status!: 'PENDING_PAYMENT' | 'ACTIVE' | 'EXPIRED' | 'CANCELLED';
}

export class RedeemCodeBatchInputDto {
  @ApiPropertyOptional({
    minimum: 1,
    maximum: 3,
    description: '省略时使用 learning.commerce.redeemMonths',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  months?: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  packageId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  count!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  validTo!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  channel!: string;
}

export class RedeemCodeBatchPatchDto extends PartialType(RedeemCodeBatchInputDto) {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'REVOKED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'REVOKED'])
  status?: string;
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class RedeemCodeBatchDto extends PlanRecordDto {
  @ApiProperty() packageName!: string;
  @ApiProperty({ minimum: 1, maximum: 3 }) months!: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  packageId!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  count!: number;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  validTo!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  channel!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  usedCount!: number;
  @ApiProperty({ enum: ['ACTIVE', 'REVOKED', 'EXPIRED'] })
  status!: 'ACTIVE' | 'REVOKED' | 'EXPIRED';
}

export class RedeemCodeDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiProperty({ enum: ['ACTIVE', 'USED', 'REVOKED', 'EXPIRED'] })
  status!: 'ACTIVE' | 'USED' | 'REVOKED' | 'EXPIRED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  usedBy?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  usedAt?: string;
}

export class LearnPackageInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  name!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  resourceIds!: string[];
  @ApiProperty({ enum: ['COURSE', 'STAGE'] })
  @IsIn(['COURSE', 'STAGE'])
  resourceType!: 'COURSE' | 'STAGE';
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  monthlyPrice!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  currency!: string;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
}

export class LearnPackagePatchDto extends PartialType(LearnPackageInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class LearnPackageDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  resourceIds!: string[];
  @ApiProperty({ enum: ['COURSE', 'STAGE'] })
  resourceType!: 'COURSE' | 'STAGE';
  @ApiProperty({ type: 'integer', minimum: 0 })
  monthlyPrice!: number;
  @ApiProperty({ type: 'string', maxLength: 200 })
  currency!: string;
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
}

export class CourseStageInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  courseId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  @IsInt()
  @Min(0)
  sort!: number;
  @ApiProperty({ enum: ['OPEN', 'PREVIOUS_COMPLETED'] })
  @IsIn(['OPEN', 'PREVIOUS_COMPLETED'])
  unlockRule!: 'OPEN' | 'PREVIOUS_COMPLETED';
}

export class CourseStagePatchDto extends PartialType(CourseStageInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class CourseStageDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  courseId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  sort!: number;
  @ApiProperty({ enum: ['OPEN', 'PREVIOUS_COMPLETED'] })
  unlockRule!: 'OPEN' | 'PREVIOUS_COMPLETED';
}

export class SkillNodeInputDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  name!: string;
  @ApiProperty({ enum: ['L1', 'L2', 'L3', 'L4'] })
  @IsIn(['L1', 'L2', 'L3', 'L4'])
  level!: 'L1' | 'L2' | 'L3' | 'L4';
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  sectionCode!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  prerequisites!: string[];
}

export class SkillNodePatchDto extends PartialType(SkillNodeInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class SkillNodeDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({ enum: ['L1', 'L2', 'L3', 'L4'] })
  level!: 'L1' | 'L2' | 'L3' | 'L4';
  @ApiProperty({ type: 'string', maxLength: 200 })
  sectionCode!: string;
  @ApiProperty({ type: 'string', maxLength: 200, isArray: true })
  prerequisites!: string[];
}

export class StampDefinitionInputDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  name!: string;
  @ApiPropertyOptional({ type: String, nullable: true, maxLength: 26 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  artFileId?: string | null;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 36500 })
  @IsInt()
  @Min(1)
  @Max(36500)
  checkInDays!: number;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  enabled!: boolean;
}

export class StampDefinitionPatchDto extends PartialType(StampDefinitionInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class StampDefinitionDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  code!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  artFileId?: string;
  @ApiProperty({ type: 'integer', minimum: 0 })
  checkInDays!: number;
  @ApiProperty({ type: 'boolean' })
  enabled!: boolean;
}

export class SkillProgressDto {
  @ApiProperty() userId!: string;
  @ApiProperty() skillCode!: string;
  @ApiProperty({ enum: ['IN_PROGRESS', 'COMPLETED'] }) status!: string;
  @ApiProperty({ type: 'object', additionalProperties: true }) evidence!: Record<string, unknown>;
  @ApiProperty({ format: 'date-time' }) updatedAt!: string;
}
export class StageUnlockInputDto {
  @ApiProperty({ maxLength: 26 }) @IsString() @MaxLength(26) userId!: string;
  @ApiPropertyOptional({ maxLength: 26 }) @IsOptional() @IsString() @MaxLength(26) teamId?: string;
  @ApiProperty({ maxLength: 500 }) @IsString() @MaxLength(500) reason!: string;
}
