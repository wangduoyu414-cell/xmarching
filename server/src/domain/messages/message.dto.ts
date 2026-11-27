import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PublicContentQueryDto } from '../content/shared.dto';
import { MemberUserDto } from '../memberships/dto';
import { MessageCategory, MessageRelatedType, MessageStatus } from '../../generated/prisma/client';
export const MESSAGE_CATEGORIES = ['GENERAL', 'EVENT', 'TRAINING', 'SHOP', 'MEMBERSHIP', 'OTHER'];
export class MessageInputDto {
  @ApiProperty({ enum: MESSAGE_CATEGORIES }) @IsIn(MESSAGE_CATEGORIES) category!: MessageCategory;
  @ApiProperty() @IsString() @Length(2, 100) subject!: string;
  @ApiProperty() @IsString() @Length(5, 2000) content!: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Length(1, 50)
  contactName?: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^\+?[0-9 ()-]{4,30}$/)
  contactPhone?: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsEmail()
  @MaxLength(254)
  contactEmail?: string;
  @ApiPropertyOptional({ enum: ['EVENT', 'ARTICLE', 'PRODUCT', 'ORDER', 'REGISTRATION'] })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['EVENT', 'ARTICLE', 'PRODUCT', 'ORDER', 'REGISTRATION'])
  relatedType?: MessageRelatedType;
  @ApiPropertyOptional({ description: 'Content ID, or the owner’s order or registration number.' })
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Length(1, 26)
  relatedId?: string;
}
export class MessageViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: MESSAGE_CATEGORIES }) category!: MessageCategory;
  @ApiProperty() subject!: string;
  @ApiProperty() content!: string;
  @ApiProperty({ type: String, nullable: true }) relatedType!: string | null;
  @ApiProperty({ type: String, nullable: true }) relatedId!: string | null;
  @ApiProperty({ enum: ['PENDING', 'REPLIED', 'CLOSED'] }) status!: MessageStatus;
  @ApiProperty({ type: String, nullable: true }) reply!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) repliedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}
export class AdminMessageDto extends MessageViewDto {
  @ApiProperty({ type: MemberUserDto }) user!: MemberUserDto;
  @ApiProperty({ type: String, nullable: true }) contactName!: string | null;
  @ApiProperty({ type: String, nullable: true }) contactPhone!: string | null;
  @ApiProperty({ type: String, nullable: true }) contactEmail!: string | null;
  @ApiProperty({ type: String, nullable: true }) repliedByName!: string | null;
}
export class MessageQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ enum: ['PENDING', 'REPLIED', 'CLOSED'] })
  @IsOptional()
  @IsIn(['PENDING', 'REPLIED', 'CLOSED'])
  status?: MessageStatus;
  @ApiPropertyOptional({ enum: MESSAGE_CATEGORIES })
  @IsOptional()
  @IsIn(MESSAGE_CATEGORIES)
  category?: MessageCategory;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) q?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) from?: string;
  @ApiPropertyOptional() @IsOptional() @IsISO8601({ strict: true }) to?: string;
}
export class MessageReplyDto {
  @ApiProperty() @IsString() @Length(2, 2000) reply!: string;
}
