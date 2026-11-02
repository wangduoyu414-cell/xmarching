import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString, Length, Matches, MaxLength } from 'class-validator';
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
  @ApiProperty({ enum: ['PC', 'WECHAT', 'MOBILE'] }) @IsIn(['PC', 'WECHAT', 'MOBILE']) env!: string;
  @ApiProperty() @IsString() @Length(1, 1000) redirect!: string;
}
export class OAuthLoginDto {
  @ApiProperty() @IsString() @Length(20, 128) code!: string;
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
  @ApiProperty() @IsString() @MaxLength(2000) url!: string;
}
export class WechatConfigDto {
  @ApiProperty() appId!: string;
  @ApiProperty({ type: 'integer' }) timestamp!: number;
  @ApiProperty() nonceStr!: string;
  @ApiProperty() signature!: string;
}
