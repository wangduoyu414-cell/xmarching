import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';

export class ImLastMessageDto {
  @ApiProperty() id!: string;
  @ApiProperty() text!: string;
  @ApiProperty({ enum: ['TEXT', 'IMAGE', 'AUDIO', 'VIDEO', 'FILE', 'LINK'] }) kind!: string;
  @ApiProperty() senderName!: string;
  @ApiProperty({ format: 'date-time' }) createdAt!: string;
}
export class ImReadInputDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) channelId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) conversationId?: string;
  @ApiProperty({ description: '已显示的 lastMessage.id；不把读取之后到达的消息一并标记' })
  @IsString()
  @Length(26, 26)
  lastMessageId!: string;
}
export class ImReadDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) unreadCount!: number;
  @ApiProperty() lastReadMessageId!: string;
}
export class ImUnreadDto {
  @ApiProperty({ type: 'integer', minimum: 0 }) channels!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) conversations!: number;
  @ApiProperty({ type: 'integer', minimum: 0 }) total!: number;
}
