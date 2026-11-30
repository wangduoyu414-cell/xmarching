import { ImLastMessageDto } from './im-read.dto';
import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsArray,
  ArrayMaxSize,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { PlanRecordDto } from './shared.dto';
export class ImQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(200) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) channelId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) conversationId?: string;
}
export class ImChannelInputDto {
  @ApiProperty({ format: 'im-space-reference' }) @IsString() @MaxLength(26) spaceId!: string;
  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true })
  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;
}
export class ImChannelPatchDto extends PartialType(ImChannelInputDto) {
  @ApiProperty() @IsInt() @Min(1) version!: number;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'ARCHIVED', 'REJECTED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'ARCHIVED', 'REJECTED'])
  status?: string;
}
export class ImGroupInputDto {
  @ApiProperty() @IsString() @MaxLength(26) teamId!: string;
  @ApiProperty() @IsString() @MaxLength(200) name!: string;
  @ApiProperty({ enum: ['INTERNAL', 'CONFIDENTIAL'] }) @IsIn(['INTERNAL', 'CONFIDENTIAL']) tier!:
    'INTERNAL' | 'CONFIDENTIAL';
  @ApiProperty({ type: String, isArray: true })
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  @MaxLength(26, { each: true })
  memberIds!: string[];
}
export class ImConversationInputDto {
  @ApiPropertyOptional({ description: '与 teamMemberId 二选一' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(26)
  userId?: string;
  @ApiPropertyOptional({ description: '当前同团名单条目 id；与 userId 二选一，仍校验双方私聊策略' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(26)
  teamMemberId?: string;
}
export class ImConversationPatchDto {
  @ApiProperty() @IsInt() @Min(1) version!: number;
  @ApiProperty({ enum: ['ACCEPT', 'BLOCK'] }) @IsIn(['ACCEPT', 'BLOCK']) action!:
    'ACCEPT' | 'BLOCK';
}
export class ImConversationDto extends PlanRecordDto {
  @ApiProperty({ type: () => ImLastMessageDto, nullable: true })
  lastMessage!: ImLastMessageDto | null;
  @ApiProperty({ type: 'integer', minimum: 0 }) unreadCount!: number;
  @ApiProperty() peerUserId!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ enum: ['PENDING', 'ACTIVE', 'BLOCKED'] }) status!: string;
  @ApiProperty() requestedBy!: string;
  @ApiPropertyOptional({ type: String, format: 'date-time' }) lastMessageAt?: string;
}
export class ImMessageInputDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) channelId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) conversationId?: string;
  @ApiProperty({ enum: ['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'FILE', 'LINK'] })
  @IsIn(['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'FILE', 'LINK'])
  kind!: string;
  @ApiPropertyOptional({ maxLength: 4000 })
  @IsOptional()
  @IsString()
  @MaxLength(4000)
  text?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) fileId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(26) forwardFromId?: string;
}
export class ImMessageDto extends PlanRecordDto {
  @ApiPropertyOptional() channelId?: string;
  @ApiPropertyOptional() conversationId?: string;
  @ApiProperty() senderId!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ enum: ['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'FILE', 'LINK'] }) kind!: string;
  @ApiProperty() text!: string;
  @ApiProperty({ description: '群消息静默投递，客户端不触发离线推送。' }) silent!: boolean;
  @ApiPropertyOptional() fileId?: string;
  @ApiProperty({
    enum: ['QUEUED', 'PENDING_REVIEW', 'SENDING', 'UNCERTAIN', 'SENT', 'BLOCKED', 'RECALLED'],
  })
  status!: string;
  @ApiPropertyOptional() reason?: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: string;
  @ApiProperty() provider!: string;
  @ApiProperty() canForward!: boolean;
  @ApiPropertyOptional() watermark?: string;
}
export class ImMessageDecisionDto {
  @ApiProperty() @IsInt() @Min(1) version!: number;
  @ApiProperty({ enum: ['APPROVE', 'REJECT'] }) @IsIn(['APPROVE', 'REJECT']) decision!:
    'APPROVE' | 'REJECT';
}
export class ImFileDto {
  @ApiProperty() fileId!: string;
  @ApiProperty() provider!: string;
  @ApiPropertyOptional() previewUrl?: string;
  @ApiPropertyOptional() simulation?: string;
  @ApiPropertyOptional({ enum: ['image/png', 'application/pdf', 'video/mp4'] })
  previewMime?: string;
  @ApiPropertyOptional() watermark?: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: string;
  @ApiProperty() downloadAllowed!: boolean;
  @ApiProperty() forwardAllowed!: boolean;
}
export class ImCallbackDto {
  @ApiProperty() @IsString() @MaxLength(26) messageId!: string;
  @ApiProperty() @IsString() @MaxLength(64) payloadHash!: string;
}
export class ImCallbackResultDto {
  @ApiProperty() allowed!: boolean;
  @ApiPropertyOptional() reason?: string;
}
export class ImAccessLogDto {
  @ApiProperty() id!: string;
  @ApiProperty() userId!: string;
  @ApiProperty() channelId!: string;
  @ApiPropertyOptional() messageId?: string;
  @ApiProperty() action!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: string;
}
export class ImGuardianContactDto {
  @ApiProperty() userId!: string;
  @ApiProperty() displayName!: string;
  @ApiProperty({ type: String, format: 'date-time' }) lastMessageAt!: string;
}
