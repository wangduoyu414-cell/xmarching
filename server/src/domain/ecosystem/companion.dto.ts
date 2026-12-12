import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsString, IsOptional, MaxLength, IsInt, Min } from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { PlanRecordDto } from './shared.dto';
import { ScopeAssigneeDto } from './identity.dto';
import { CompanionCitationDto } from './live.dto';
export class KnowledgeAskDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) sessionId?: string;
  @ApiProperty({ maxLength: 2000 }) @IsString() @MaxLength(2000) message!: string;
}
export class CompanionQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) status?: string;
}
export class CompanionTurnDto {
  @ApiProperty() id!: string;
  @ApiProperty() sessionId!: string;
  @ApiProperty() question!: string;
  @ApiProperty() answer!: string;
  @ApiProperty({ type: () => CompanionCitationDto, isArray: true })
  citations!: CompanionCitationDto[];
  @ApiProperty() provider!: string;
  @ApiProperty({ enum: ['AI'] }) label!: 'AI';
  @ApiProperty({
    enum: ['GENERATING', 'ANSWERED', 'OUT_OF_SCOPE', 'NO_EVIDENCE', 'CONTENT_REJECTED', 'FAILED'],
  })
  status!: string;
  @ApiProperty() canHandoff!: boolean;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
export class CompanionSessionDto extends PlanRecordDto {
  @ApiPropertyOptional({ type: () => ScopeAssigneeDto, isArray: true })
  handoffRecipients?: ScopeAssigneeDto[];
  @ApiPropertyOptional()
  alreadyHandedOff?: boolean;
  @ApiPropertyOptional() lessonId?: string;
  @ApiProperty({ enum: ['LESSON', 'KNOWLEDGE'] }) mode!: string;
  @ApiProperty() status!: string;
  @ApiProperty({ format: 'date-time' }) expiresAt!: string;
  @ApiProperty({ type: () => CompanionTurnDto, isArray: true }) turns!: CompanionTurnDto[];
}
export class CompanionTaskDto extends PlanRecordDto {
  @ApiProperty() sessionId!: string;
  @ApiProperty() studentName!: string;
  @ApiPropertyOptional() teacherUserId?: string;
  @ApiPropertyOptional() teacherName?: string;
  @ApiProperty() reason!: string;
  @ApiPropertyOptional() reply?: string;
  @ApiProperty({ enum: ['PENDING', 'ASSIGNED', 'RESOLVED', 'CANCELLED'] }) status!: string;
  @ApiPropertyOptional({ type: () => CompanionTurnDto, isArray: true }) turns?: CompanionTurnDto[];
}
export class CompanionAssignDto {
  @ApiProperty() @IsInt() @Min(1) version!: number;
  @ApiProperty({ format: 'companion-teacher-reference' })
  @IsString()
  @MaxLength(26)
  teacherUserId!: string;
}
export class CompanionReplyDto {
  @ApiProperty() @IsInt() @Min(1) version!: number;
  @ApiProperty() @IsString() @MaxLength(4000) text!: string;
}
export class CompanionUsageDto {
  @ApiProperty() used!: number;
  @ApiProperty() dailyLimit!: number;
  @ApiProperty() remaining!: number;
  @ApiProperty({ format: 'date-time' }) resetsAt!: string;
}
