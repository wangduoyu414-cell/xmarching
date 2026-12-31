import { ImLastMessageDto } from './im-read.dto';
import { IsDefined } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType, OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsNumber,
  Min,
  Max,
  IsString,
  MaxLength,
  IsDateString,
  ValidateNested,
  IsArray,
  ArrayMaxSize,
  IsOptional,
  IsInt,
  IsIn,
  ArrayMinSize,
  ArrayUnique,
} from 'class-validator';
import { PlanRecordDto, PlanListQueryDto } from './shared.dto';

export class LiveAudienceScopeDto {
  @ApiProperty({ enum: ['PLATFORM', 'SCHOOL', 'TEAM', 'CAMP'] })
  @IsIn(['PLATFORM', 'SCHOOL', 'TEAM', 'CAMP'])
  scopeType!: 'PLATFORM' | 'SCHOOL' | 'TEAM' | 'CAMP';
  @ApiProperty({ maxLength: 26 }) @IsString() @MaxLength(26) scopeId!: string;
}
export class LiveQuizInputDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) skillCode?: string;
  @ApiProperty() @IsString() @MaxLength(64) id!: string;
  @ApiProperty() @IsString() @MaxLength(500) question!: string;
  @ApiProperty({ type: String, isArray: true })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  options!: string[];
  @ApiProperty({ minimum: 0, maximum: 5 }) @IsInt() @Min(0) @Max(5) correctIndex!: number;
}
export class LiveQuizDto {
  @ApiPropertyOptional() skillCode?: string;
  @ApiProperty() id!: string;
  @ApiProperty() question!: string;
  @ApiProperty({ type: String, isArray: true }) options!: string[];
  @ApiPropertyOptional() correctIndex?: number;
}
export class LivePresentationDto {
  @ApiProperty({ enum: ['NONE', 'DEMO', 'TIMELINE', 'LESSON'] })
  @IsIn(['NONE', 'DEMO', 'TIMELINE', 'LESSON'])
  kind!: 'NONE' | 'DEMO' | 'TIMELINE' | 'LESSON';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) resourceId?: string;
  @ApiProperty({ minimum: 0, maximum: 86400 })
  @IsNumber()
  @Min(0)
  @Max(86400)
  positionSeconds!: number;
  @ApiProperty() @IsBoolean() playing!: boolean;
  @ApiPropertyOptional() serverAt?: string;
}
export class LivePresentationInputDto extends OmitType(LivePresentationDto, ['serverAt'] as const) {
  @ApiProperty() @IsInt() @Min(1) version!: number;
}
export class LiveQuizAnswerDto {
  @ApiProperty() @IsString() @MaxLength(64) id!: string;
  @ApiProperty({ minimum: 0, maximum: 5 }) @IsInt() @Min(0) @Max(5) answerIndex!: number;
}
export class LiveQuizResultDto {
  @ApiProperty() id!: string;
  @ApiProperty() answerIndex!: number;
  @ApiProperty() correct!: boolean;
}
export class LiveQueryDto extends PlanListQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) sessionId?: string;
}
export class LiveListQueryDto extends LiveQueryDto {
  @ApiPropertyOptional({ enum: ['PLATFORM', 'SCHOOL', 'TEAM', 'CAMP'] })
  @IsOptional()
  @IsIn(['PLATFORM', 'SCHOOL', 'TEAM', 'CAMP'])
  declare scopeType?: 'PLATFORM' | 'SCHOOL' | 'TEAM' | 'CAMP';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  declare scopeId?: string;
}
export class LiveMicInputDto {
  @ApiProperty({ enum: ['REQUEST', 'INVITE', 'ACCEPT', 'STOP', 'REMOVE', 'RESTORE'] })
  @IsIn(['REQUEST', 'INVITE', 'ACCEPT', 'STOP', 'REMOVE', 'RESTORE'])
  action!: 'REQUEST' | 'INVITE' | 'ACCEPT' | 'STOP' | 'REMOVE' | 'RESTORE';
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) userId?: string;
}
export class LiveMessageInputDto {
  @ApiProperty({ maxLength: 1000 }) @IsString() @MaxLength(1000) text!: string;
}
export class LiveMessageDto {
  @ApiProperty() id!: string;
  @ApiProperty() sessionId!: string;
  @ApiPropertyOptional() userId?: string;
  @ApiProperty() text!: string;
  @ApiProperty({ enum: ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'BLOCKED'] }) status!: string;
  @ApiProperty() version!: number;
  @ApiProperty() createdAt!: string;
}
export class LiveModerationDto {
  @ApiProperty() @IsInt() @Min(1) version!: number;
  @ApiProperty({ enum: ['APPROVED', 'REJECTED'] }) @IsIn(['APPROVED', 'REJECTED']) status!:
    'APPROVED' | 'REJECTED';
}
export class LiveSessionInputDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(64) courseId?: string;
  @ApiPropertyOptional({ type: () => LiveQuizInputDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LiveQuizInputDto)
  quizzes?: LiveQuizInputDto[];
  @ApiProperty({ type: 'string', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  hostUserId!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  assistantIds!: string[];
  @ApiProperty({ type: () => LiveAudienceScopeDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => LiveAudienceScopeDto)
  audienceScope!: LiveAudienceScopeDto;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  startAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  @IsDateString()
  endAt!: string;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  allowBulletComments!: boolean;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  inviteOnlyMic!: boolean;
  @ApiProperty({ type: 'boolean' })
  @IsBoolean()
  replayDownload!: boolean;
}

export class LiveSessionPatchDto extends PartialType(LiveSessionInputDto) {
  @ApiProperty({ type: 'integer', minimum: 1 }) @IsInt() @Min(1) version!: number;
}

export class LiveRecordingStatusDto {
  @ApiProperty({
    enum: [
      'STARTING',
      'RECORDING',
      'STOPPING',
      'PROCESSING',
      'TRANSFERRING',
      'READY',
      'UNCERTAIN',
      'FAILED',
    ],
  })
  status!: string;
  @ApiProperty({ type: 'integer', minimum: 0 }) partsTotal!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) partsReady!: number;
  @ApiPropertyOptional({ maxLength: 100 }) errorCode?: string;
}
export class LivePersonDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
}
export class LiveSessionDto extends PlanRecordDto {
  @ApiPropertyOptional({ description: 'Current viewer has staff access to this classroom.' })
  canManage?: boolean;
  @ApiPropertyOptional({
    type: () => LiveRecordingStatusDto,
    description: 'Staff only; provider IDs and source URLs are never exposed.',
  })
  recording?: LiveRecordingStatusDto;
  @ApiPropertyOptional() courseId?: string;
  @ApiProperty({ type: () => LiveQuizDto, isArray: true }) quizzes!: LiveQuizDto[];
  @ApiProperty({ type: () => LivePresentationDto }) presentation!: LivePresentationDto;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  hostUserId!: string;
  @ApiProperty({ type: () => LivePersonDto })
  host!: LivePersonDto;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  assistantIds!: string[];
  @ApiProperty({ type: () => LivePersonDto, isArray: true })
  assistants!: LivePersonDto[];
  @ApiProperty({ type: () => LiveAudienceScopeDto })
  audienceScope!: LiveAudienceScopeDto;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  startAt!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  endAt!: string;
  @ApiProperty({ type: 'boolean' })
  allowBulletComments!: boolean;
  @ApiProperty({ type: 'boolean' })
  inviteOnlyMic!: boolean;
  @ApiProperty({ type: 'boolean' })
  replayDownload!: boolean;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  trtcRoomId?: string;
  @ApiProperty({ enum: ['SCHEDULED', 'MISSED', 'LIVE', 'ENDED', 'REPLAY_READY', 'CANCELLED'] })
  status!: 'SCHEDULED' | 'MISSED' | 'LIVE' | 'ENDED' | 'REPLAY_READY' | 'CANCELLED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  replayLessonId?: string;
}

export class LiveJoinQueryDto {
  @ApiPropertyOptional({
    enum: ['COURSEWARE', 'RTC'],
    description:
      'COURSEWARE skips media credentials. RTC requires an available provider. Omit to use the configured provider, including OFF.',
  })
  @IsOptional()
  @IsIn(['COURSEWARE', 'RTC'])
  mode?: 'COURSEWARE' | 'RTC';
}

export class LiveAdmissionAttendanceDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) presentSeconds!: number;
  @ApiProperty() checkedIn!: boolean;
  @ApiProperty({ enum: ['OFF', 'REQUESTED', 'INVITED', 'ON', 'REMOVED'] }) micStatus!: string;
}

export class LiveJoinDto {
  @ApiPropertyOptional({ type: () => LiveAdmissionAttendanceDto })
  attendance?: LiveAdmissionAttendanceDto;
  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: 86400,
    description:
      'Learner attendance requirement at admission in seconds. Check-in uses the current policy.',
  })
  attendanceSeconds?: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  sessionId!: string;
  @ApiProperty({ enum: ['OFF', 'MOCK', 'TRTC'] })
  provider!: 'OFF' | 'MOCK' | 'TRTC';
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  sdkAppId?: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  userId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 1024 })
  userSig?: string;
  @ApiPropertyOptional({
    type: 'string',
    maxLength: 1024,
    description:
      'TRTC room-scoped permission ticket; pass with string roomId when joining or changing SDK role.',
  })
  privateMapKey?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200 })
  roomId?: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt?: string;
  @ApiProperty({ enum: ['HOST', 'ASSISTANT', 'GUEST', 'VIEWER'] })
  role!: 'HOST' | 'ASSISTANT' | 'GUEST' | 'VIEWER';
  @ApiPropertyOptional() cdnUrl?: string;
}

export class LiveAttendanceInputDto {
  @ApiPropertyOptional({ type: 'number', minimum: 0, maximum: 100 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  followAlongCompletion?: number;
  @ApiPropertyOptional({ type: () => LiveQuizAnswerDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => LiveQuizAnswerDto)
  quizAnswers?: LiveQuizAnswerDto[];
}

export class LiveAttendanceDto {
  @ApiPropertyOptional({
    description: 'Attendance roster only. True for a current seat in an active class.',
  })
  isPresent?: boolean;
  @ApiProperty() presentSeconds!: number;
  @ApiProperty() lastSeenAt!: string;
  @ApiProperty({ enum: ['OFF', 'REQUESTED', 'INVITED', 'ON', 'REMOVED'] }) micStatus!: string;
  @ApiProperty({ type: () => LiveQuizResultDto, isArray: true }) quizResults!: LiveQuizResultDto[];
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  sessionId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  userName!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  joinedAt!: string;
  @ApiProperty({ type: 'boolean' })
  checkedIn!: boolean;
  @ApiPropertyOptional({ type: 'number', minimum: 0 })
  followAlongCompletion?: number;
}

export class CompanionMessageInputDto {
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  @IsOptional()
  @IsString()
  @MaxLength(64)
  sessionId?: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  lessonId!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  message!: string;
}

export class CompanionCitationDto {
  @ApiProperty() sourceVersion!: string;
  @ApiProperty() authorName!: string;
  @ApiProperty() href!: string;
  @ApiProperty({ enum: ['COURSE', 'LESSON', 'CARD', 'POST'] })
  type!: 'COURSE' | 'LESSON' | 'CARD' | 'POST';
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  excerpt!: string;
}

export class CompanionEventDto {
  @ApiProperty({ enum: ['AI'] }) label!: 'AI';
  @ApiProperty() provider!: string;
  @ApiProperty({ enum: ['START', 'DELTA', 'CITATIONS', 'HANDOFF', 'DONE', 'ERROR'] })
  event!: 'START' | 'DELTA' | 'CITATIONS' | 'HANDOFF' | 'DONE' | 'ERROR';
  @ApiProperty({ type: 'string', maxLength: 64 })
  sessionId!: string;
  @ApiPropertyOptional({ type: 'string', maxLength: 20000 })
  text?: string;
  @ApiPropertyOptional({ type: () => CompanionCitationDto, isArray: true })
  citations?: CompanionCitationDto[];
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  requestId?: string;
}

export class CompanionHandoffInputDto {
  @ApiProperty({ type: [String], minItems: 1, maxItems: 100, uniqueItems: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(26, { each: true })
  turnIds!: string[];

  @ApiProperty({ type: [String], minItems: 1, maxItems: 8, uniqueItems: true })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(8)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(26, { each: true })
  teacherUserIds!: string[];

  @ApiProperty({ type: 'string', maxLength: 64 })
  @IsString()
  @MaxLength(64)
  sessionId!: string;
  @ApiProperty({ type: 'string', maxLength: 20000 })
  @IsString()
  @MaxLength(20000)
  reason!: string;
}

export class CompanionHandoffDto {
  @ApiProperty() version!: number;
  @ApiProperty({ type: 'string', maxLength: 64 })
  taskId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  sessionId!: string;
  @ApiProperty({ enum: ['PENDING', 'ASSIGNED', 'RESOLVED', 'CANCELLED'] })
  status!: 'PENDING' | 'ASSIGNED' | 'RESOLVED' | 'CANCELLED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  teacherUserId?: string;
}

export class ImUserSigDto {
  @ApiProperty({ enum: ['MOCK', 'TENCENT_IM'] })
  provider!: 'MOCK' | 'TENCENT_IM';
  @ApiProperty({ type: 'string', maxLength: 200 })
  sdkAppId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  userId!: string;
  @ApiProperty({ type: 'string', maxLength: 1024 })
  userSig!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt!: string;
}

export class ImChannelDto extends PlanRecordDto {
  @ApiProperty({ type: () => ImLastMessageDto, nullable: true })
  lastMessage!: ImLastMessageDto | null;
  @ApiProperty({ type: 'integer', minimum: 0 }) unreadCount!: number;
  @ApiProperty({ enum: ['PENDING', 'ACTIVE', 'ARCHIVED', 'REJECTED'] }) status!: string;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) expiresAt?: string;
  @ApiProperty() kind!: string;
  @ApiProperty() scopeType!: string;
  @ApiProperty() scopeId!: string;
  @ApiPropertyOptional() watermark?: string;
  @ApiProperty() downloadAllowed!: boolean;
  @ApiProperty() forwardAllowed!: boolean;
  @ApiProperty({ type: 'string', maxLength: 64 })
  spaceId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  name!: string;
  @ApiProperty({ enum: ['PUBLIC', 'INTERNAL', 'CONFIDENTIAL'] })
  tier!: 'PUBLIC' | 'INTERNAL' | 'CONFIDENTIAL';
  @ApiProperty({ type: 'string', maxLength: 200 })
  vendorGroupId!: string;
  @ApiProperty({ type: 'boolean' })
  canPost!: boolean;
}
