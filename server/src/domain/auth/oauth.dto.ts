import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsIn, IsString, Length, Matches, MaxLength } from 'class-validator';
import { TargetDto } from './user.dto';
export const OAUTH_PROVIDERS = [
  'WECHAT_OPEN',
  'WECHAT_MP',
  'QQ',
  'XHS',
  'GOOGLE',
  'APPLE',
] as const;
export class OAuthQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) lang?: string;
  @ApiProperty({ enum: ['PC', 'WECHAT', 'MOBILE'] }) @IsIn(['PC', 'WECHAT', 'MOBILE']) env!: string;
  @ApiProperty({
    description:
      'Website callback URL. In LIVE mode it must exactly match the configured provider redirect URI.',
  })
  @IsString()
  @Length(1, 1000)
  redirect!: string;
}
export class OAuthLoginDto {
  @ApiProperty({ minLength: 1, maxLength: 4096 }) @IsString() @Length(1, 4096) code!: string;
  @ApiProperty() @IsString() @Length(20, 128) state!: string;
}
export class OAuthBindDto extends TargetDto {
  @ApiProperty() @IsString() @Length(20, 128) bindTicket!: string;
  @ApiProperty() @Matches(/^\d{6}$/) code!: string;
}
export class OAuthUrlDto {
  @ApiProperty() url!: string;
  @ApiProperty() state!: string;
}
export class OAuthProfileDto {
  @ApiProperty({ type: String, nullable: true }) nickname!: string | null;
  @ApiProperty({ type: String, nullable: true }) avatarUrl!: string | null;
}
export class NeedBindDto {
  @ApiProperty({ enum: [true] }) needBind!: boolean;
  @ApiProperty() bindTicket!: string;
  @ApiProperty({ type: OAuthProfileDto }) profile!: OAuthProfileDto;
  @ApiProperty({ type: 'integer' }) expiresIn!: number;
}
export class IdentityDto {
  @ApiProperty({ enum: OAUTH_PROVIDERS }) provider!: string;
  @ApiProperty({ type: String, format: 'date-time' }) createdAt!: Date;
}
export class WechatConfigQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(35) lang?: string;
  @ApiProperty() @IsString() @MaxLength(2000) url!: string;
}
export class WechatConfigDto {
  @ApiProperty() appId!: string;
  @ApiProperty({ type: 'integer' }) timestamp!: number;
  @ApiProperty() nonceStr!: string;
  @ApiProperty() signature!: string;
}
export class AppleNotificationDto {
  @ApiProperty({ description: 'Apple-signed server-to-server notification JWT', maxLength: 16384 })
  @IsString()
  @Length(1, 16384)
  payload!: string;
}
export class OAuthCallbackAckDto {
  @ApiProperty({ enum: [true] }) accepted!: boolean;
}
