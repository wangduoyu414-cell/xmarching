import { IsDefined } from 'class-validator';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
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
} from 'class-validator';
import { PlanRecordDto, PlanScopeDto, PolicyObjectFieldDto } from './shared.dto';

export class LiveSessionInputDto {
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
  @ApiProperty({ type: () => PlanScopeDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => PlanScopeDto)
  audienceScope!: PlanScopeDto;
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

export class LiveSessionDto extends PlanRecordDto {
  @ApiProperty({ type: 'string', maxLength: 200 })
  title!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  hostUserId!: string;
  @ApiProperty({ type: 'string', maxLength: 64, isArray: true })
  assistantIds!: string[];
  @ApiProperty({ type: () => PlanScopeDto })
  audienceScope!: PlanScopeDto;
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
  @ApiProperty({ enum: ['SCHEDULED', 'LIVE', 'ENDED', 'REPLAY_READY', 'CANCELLED'] })
  status!: 'SCHEDULED' | 'LIVE' | 'ENDED' | 'REPLAY_READY' | 'CANCELLED';
  @ApiPropertyOptional({ type: 'string', maxLength: 64 })
  replayLessonId?: string;
}

export class LiveJoinDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  sessionId!: string;
  @ApiProperty({ enum: ['MOCK', 'TRTC'] })
  provider!: 'MOCK' | 'TRTC';
  @ApiProperty({ type: 'string', maxLength: 200 })
  sdkAppId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  userId!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  userSig!: string;
  @ApiProperty({ type: 'string', maxLength: 200 })
  roomId!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt!: string;
  @ApiProperty({ enum: ['HOST', 'GUEST', 'VIEWER'] })
  role!: 'HOST' | 'GUEST' | 'VIEWER';
}

export class LiveAttendanceInputDto {
  @ApiPropertyOptional({ type: 'number', minimum: 0, maximum: 100 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  followAlongCompletion?: number;
  @ApiPropertyOptional({ type: () => PolicyObjectFieldDto, isArray: true })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PolicyObjectFieldDto)
  quizAnswers?: PolicyObjectFieldDto[];
}

export class LiveAttendanceDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  sessionId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  userId!: string;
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
  @ApiProperty({ type: 'string', maxLength: 64 })
  taskId!: string;
  @ApiProperty({ type: 'string', maxLength: 64 })
  sessionId!: string;
  @ApiProperty({ enum: ['PENDING', 'ASSIGNED'] })
  status!: 'PENDING' | 'ASSIGNED';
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
  @ApiProperty({ type: 'string', maxLength: 200 })
  userSig!: string;
  @ApiProperty({ type: 'string', maxLength: 200, format: 'date-time' })
  expiresAt!: string;
}

export class ImChannelDto {
  @ApiProperty({ type: 'string', maxLength: 64 })
  id!: string;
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
