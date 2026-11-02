import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { PublicContentQueryDto } from '../content/shared.dto';
import { NewsletterSubscriberStatus } from '../../generated/prisma/client';
export class NewsletterInputDto {
  @ApiProperty() @IsEmail() @MaxLength(254) email!: string;
  @ApiProperty() @IsString() @Length(2, 10) locale!: string;
  @ApiProperty({ maxLength: 2048 }) @IsString() @Length(1, 2048) captchaTicket!: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(50)
  source?: string;
}
export class NewsletterTokenDto {
  @ApiProperty() @IsString() @Matches(/^[A-Za-z0-9_-]{32,64}$/) token!: string;
}
export class NewsletterPendingDto {
  @ApiProperty({ enum: ['PENDING', 'ACTIVE'] }) status!: 'PENDING' | 'ACTIVE';
}
export class NewsletterActiveDto {
  @ApiProperty({ enum: ['ACTIVE'] }) status!: 'ACTIVE';
}
export class NewsletterUnsubscribedDto {
  @ApiProperty({ enum: ['UNSUBSCRIBED'] }) status!: 'UNSUBSCRIBED';
}
export class SubscriberDto {
  @ApiProperty() id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() locale!: string;
  @ApiProperty({ enum: ['PENDING', 'ACTIVE', 'UNSUBSCRIBED'] }) status!: NewsletterSubscriberStatus;
  @ApiProperty({ type: String, nullable: true }) source!: string | null;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) confirmedAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) unsubscribedAt!: Date | null;
}
export class SubscriberQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional({ enum: ['PENDING', 'ACTIVE', 'UNSUBSCRIBED'] })
  @IsOptional()
  @IsIn(['PENDING', 'ACTIVE', 'UNSUBSCRIBED'])
  status?: NewsletterSubscriberStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(10) locale?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(254) q?: string;
}
