import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsString,
  Length,
  ValidateIf,
} from 'class-validator';
import { PublicContentQueryDto } from '../content/shared.dto';
export class InboxQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_o, v) => v !== undefined)
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  unreadOnly?: boolean;
}
export class MarkNotificationsDto {
  @ApiPropertyOptional({ type: [String] })
  @ValidateIf((_o, v) => v !== undefined)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayUnique()
  @IsString({ each: true })
  @Length(26, 26, { each: true })
  ids?: string[];
  @ApiPropertyOptional({ type: Boolean })
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  all?: boolean;
}
export class NotificationViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() key!: string;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiProperty({ type: String, nullable: true }) link!: string | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) readAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}
export class UnreadCountDto {
  @ApiProperty({ type: 'integer' }) count!: number;
}
