import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PaginationDto } from '../../common/pagination';
import { NotificationTemplateChannel } from '../../generated/prisma/client';
const CHANNELS = ['EMAIL', 'SMS', 'INBOX', 'WECHAT_SUBSCRIBE'];
export class TemplateInputDto {
  @ApiProperty() @Matches(/^[A-Za-z][A-Za-z0-9_]{0,59}$/) key!: string;
  @ApiProperty({ enum: CHANNELS }) @IsIn(CHANNELS) channel!: NotificationTemplateChannel;
  @ApiProperty() @IsString() @Length(2, 10) locale!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @MaxLength(200)
  subject?: string | null;
  @ApiProperty({
    description:
      'WECHAT_SUBSCRIBE: JSON of 2–5 static thing/phrase/date/time fields; {{date}} is the only variable. No private notification text is forwarded.',
  })
  @IsString()
  @Length(1, 30000)
  @Matches(/\S/)
  body!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  @ValidateIf((_o, v) => v !== undefined && v !== null)
  @IsString()
  @Length(1, 50)
  providerTemplateCode?: string | null;
  @ApiProperty() @IsBoolean() enabled!: boolean;
}
export class TemplatePatchDto extends PartialType(TemplateInputDto, {
  skipNullProperties: false,
}) {}
export class TemplateQueryDto extends PaginationDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) key?: string;
  @ApiPropertyOptional({ enum: CHANNELS })
  @IsOptional()
  @IsIn(CHANNELS)
  channel?: NotificationTemplateChannel;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) locale?: string;
}
export class TemplateTestDto {
  @ApiProperty({
    description: 'EMAIL: email address; SMS: E.164 number; INBOX: active user ID.',
  })
  @IsString()
  @Length(1, 254)
  to!: string;
}
export class TemplateTestResultDto {
  @ApiProperty({ type: String, nullable: true }) jobId!: string | null;
  @ApiProperty() skipped!: boolean;
}
export class AdminTemplateDto {
  @ApiProperty() id!: string;
  @ApiProperty() key!: string;
  @ApiProperty({ enum: CHANNELS }) channel!: string;
  @ApiProperty() locale!: string;
  @ApiProperty({ type: String, nullable: true }) subject!: string | null;
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, nullable: true }) providerTemplateCode!: string | null;
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
