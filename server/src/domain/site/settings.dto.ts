import { ApiExtraModels, ApiProperty, ApiPropertyOptional, getSchemaPath } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDefined,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { HomeHeroSettingDto } from './home-hero.dto';
import { SOCIAL_PLACEMENTS, SOCIAL_PLATFORMS, type SocialPlacement } from './social';
export class AppBasicSettingDto {
  @ApiProperty({ enum: ['Asia/Shanghai'] })
  @IsIn(['Asia/Shanghai'])
  businessTimezone!: 'Asia/Shanghai';
}
export class SiteBasicSettingDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  name!: Record<string, string>;
  @ApiProperty({ type: String, nullable: true }) @Allow() logoFileId!: string | null;
  @ApiProperty({ type: String, nullable: true }) @Allow() faviconFileId!: string | null;
}
export class SiteContactSettingDto {
  @ApiProperty() @IsString() @MaxLength(254) @IsEmail() email!: string;
  @ApiProperty() @IsString() @MaxLength(100) phone!: string;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  address!: Record<string, string>;
}
export class SocialSettingItemDto {
  @ApiProperty({ enum: [...SOCIAL_PLATFORMS] })
  @IsIn(SOCIAL_PLATFORMS)
  platform!: (typeof SOCIAL_PLATFORMS)[number];
  @ApiPropertyOptional({
    description: 'Stable key; existing single-platform records use their platform code.',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @Matches(/^[A-Za-z0-9_-]{1,64}$/)
  id?: string;
  @ApiPropertyOptional({
    description: 'Display label override; required for a published custom platform.',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(60)
  label?: string;
  @ApiPropertyOptional({
    description: 'Optional public CONTENT_IMAGE replacing the built-in platform logo.',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Length(26, 26)
  iconFileId?: string;
  @ApiPropertyOptional({
    enum: [...SOCIAL_PLACEMENTS],
    isArray: true,
    description:
      'Omitted by legacy records: display in all placements. Array order of accounts controls display order.',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsArray()
  @ArrayMaxSize(4)
  @ArrayUnique()
  @IsIn(SOCIAL_PLACEMENTS, { each: true })
  placements?: SocialPlacement[];
  @ApiPropertyOptional({
    description: 'Published profile name visitors can search for on the platform',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(100)
  accountName?: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(2048)
  url?: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @Length(26, 26)
  qrFileId?: string;
  @ApiProperty() @IsBoolean() enabled!: boolean;
}
export class SiteIcpSettingDto {
  @ApiProperty() @IsString() @MaxLength(255) icpNumber!: string;
  @ApiProperty() @IsString() @MaxLength(2048) icpUrl!: string;
  @ApiProperty() @IsString() @MaxLength(255) policeNumber!: string;
  @ApiProperty() @IsString() @MaxLength(2048) policeUrl!: string;
}
export class SiteSeoSettingDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  title!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  description!: Record<string, string>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  keywords!: Record<string, string>;
}
export class FeaturesSettingDto {
  @ApiProperty() @IsBoolean() eventOnlineRegistration!: boolean;
  @ApiProperty() @IsBoolean() voting!: boolean;
  @ApiProperty() @IsBoolean() likes!: boolean;
  @ApiProperty() @IsBoolean() favorites!: boolean;
  @ApiProperty() @IsBoolean() messages!: boolean;
  @ApiProperty() @IsBoolean() newsletter!: boolean;
  @ApiProperty() @IsBoolean() notificationsInbox!: boolean;
  @ApiProperty() @IsBoolean() machineTranslation!: boolean;
  @ApiProperty() @IsBoolean() wechatLogin!: boolean;
  @ApiProperty() @IsBoolean() qqLogin!: boolean;
  @ApiProperty() @IsBoolean() xhsLogin!: boolean;
  @ApiProperty() @IsBoolean() googleLogin!: boolean;
  @ApiProperty() @IsBoolean() appleLogin!: boolean;
  @ApiProperty() @IsBoolean() onlinePayment!: boolean;
}
export class AuthPolicySettingDto {
  @ApiProperty({ type: 'integer', minimum: 0, maximum: 18 })
  @IsInt()
  @Min(0)
  @Max(18)
  minorAgeThreshold!: number;
  @ApiProperty({ enum: ['BLOCK', 'GUARDIAN_DECLARATION'] })
  @IsIn(['BLOCK', 'GUARDIAN_DECLARATION'])
  minorPolicy!: 'BLOCK' | 'GUARDIAN_DECLARATION';
  @ApiProperty({ type: 'integer', minimum: 8, maximum: 32 })
  @IsInt()
  @Min(8)
  @Max(32)
  passwordMinLength!: number;
  @ApiProperty() @IsBoolean() smsLoginAutoRegister!: boolean;
  @ApiProperty({
    oneOf: [
      { type: 'string', enum: ['*'] },
      { type: 'array', items: { type: 'string' } },
    ],
  })
  @IsDefined()
  @Allow()
  allowedSmsCallingCodes!: '*' | string[];
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  deletionCoolingOffDays!: number;
}
export class SmsLimitsSettingDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perTargetIntervalSec!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perTargetHourly!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perTargetDaily!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perIpHourly!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perIpDaily!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perDeviceHourly!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  globalDaily!: number;
  @ApiProperty({ minimum: 0, maximum: 1 }) @IsNumber() @Min(0) @Max(1) alertRatio!: number;
}
export class EmailLimitsSettingDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perTargetIntervalSec!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perTargetHourly!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perTargetDaily!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perIpHourly!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  perIpDaily!: number;
}
export class CaptchaSettingDto {
  @ApiProperty() @IsBoolean() sendCode!: boolean;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  passwordLoginAfterFailures!: number;
  @ApiProperty() @IsBoolean() newsletter!: boolean;
  @ApiProperty() @IsBoolean() vote!: boolean;
}
export class I18nSettingDto {
  @ApiProperty() @IsString() @MaxLength(10) defaultLocale!: string;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsString({ each: true })
  legalBindingLocales!: string[];
  @ApiProperty() @IsBoolean() autoTranslateOnPublish!: boolean;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  dailyCharLimit!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  maxCharsPerTask!: number;
}
export class FxSettingDto {
  @ApiProperty({
    type: 'integer',
    minimum: 1,
    maximum: 10080,
    description:
      'Refresh interval in minutes. FRANKFURTER uses a minimum of 1440 minutes, including stale-age calculations.',
  })
  @IsInt()
  @Min(1)
  @Max(10080)
  refreshMinutes!: number;
  @ApiProperty() @IsBoolean() locked!: boolean;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 1000 })
  @IsInt()
  @Min(1)
  @Max(1000)
  staleAfterCycles!: number;
}
export class OrderSettingDto {
  @ApiProperty({ enum: ['CONTACT_ONLY', 'OFFLINE_CONFIRM', 'ONLINE_PAYMENT'] })
  @IsIn(['CONTACT_ONLY', 'OFFLINE_CONFIRM', 'ONLINE_PAYMENT'])
  mode!: 'CONTACT_ONLY' | 'OFFLINE_CONFIRM' | 'ONLINE_PAYMENT';
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  bankTransferEnabled?: boolean;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  wechatPayEnabled?: boolean;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsBoolean()
  alipayEnabled?: boolean;
  @ApiPropertyOptional({ enum: ['MANUAL', 'FREE_SHIPPING', 'FIXED_SHIPPING'] })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn(['MANUAL', 'FREE_SHIPPING', 'FIXED_SHIPPING'])
  shippingMode?: 'MANUAL' | 'FREE_SHIPPING' | 'FIXED_SHIPPING';
  @ApiPropertyOptional({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @ValidateIf((o, v) => o.shippingMode === 'FIXED_SHIPPING' || v !== undefined)
  @IsInt()
  @Min(1)
  @Max(2147483647)
  fixedShippingFeeBase?: number;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(120)
  @Matches(/^[^\r\n]*$/)
  bankAccountName?: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(120)
  @Matches(/^[^\r\n]*$/)
  bankName?: string;
  @ApiPropertyOptional()
  @ValidateIf((_o, v) => v !== undefined)
  @IsString()
  @MaxLength(50)
  @Matches(/^[0-9 ]*$/)
  bankAccountNumber?: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 500 })
  @IsInt()
  @Min(1)
  @Max(500)
  maxItems!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100000 })
  @IsInt()
  @Min(1)
  @Max(100000)
  maxQtyPerItem!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  paymentDeadlineDays!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  autoCompleteDays!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  paymentInstructions!: Record<string, string>;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @IsEmail({}, { each: true })
  adminNotifyEmails!: string[];
}
export class RegistrationSettingDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  paymentDeadlineDays!: number;
  @ApiProperty() @IsBoolean() quotaCountsSubmitted!: boolean;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 100 })
  @IsInt()
  @Min(1)
  @Max(100)
  maxAttachments!: number;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  paymentInstructions!: Record<string, string>;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @IsEmail({}, { each: true })
  adminNotifyEmails!: string[];
}
export class MembershipSettingDto {
  @ApiProperty() @IsString() @MaxLength(30) defaultLevelCode!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 365 })
  @IsInt()
  @Min(1)
  @Max(365)
  expiryReminderDays!: number;
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @IsEmail({}, { each: true })
  adminNotifyEmails!: string[];
}
export class MessageSettingDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsString({ each: true })
  @IsEmail({}, { each: true })
  adminNotifyEmails!: string[];
}
export class VoteAnomalySettingDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  ipDailyVotes!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  ipDistinctUsers!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  deviceDistinctUsers!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  newAccountHours!: number;
}
export class VoteSettingDto {
  @ApiProperty({ type: VoteAnomalySettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => VoteAnomalySettingDto)
  anomaly!: VoteAnomalySettingDto;
}
export class RankingSettingDto {
  @ApiProperty({ enum: ['LATEST', 'AVG_LAST_3'] }) @IsIn(['LATEST', 'AVG_LAST_3']) officialSortBy!:
    'LATEST' | 'AVG_LAST_3';
}
export class UploadLimitSettingDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ArrayUnique()
  @IsString({ each: true })
  mime!: string[];
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 2147483647 })
  @IsInt()
  @Min(1)
  @Max(2147483647)
  maxBytes!: number;
  @ApiProperty({ enum: ['PUBLIC', 'PRIVATE'] }) @IsIn(['PUBLIC', 'PRIVATE']) bucket!:
    'PUBLIC' | 'PRIVATE';
}
export class UploadLimitsSettingDto {
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  MARKET_ASSET!: UploadLimitSettingDto;

  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  ASSESSMENT_AUDIO!: UploadLimitSettingDto;

  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  ORG_PRODUCT_IMAGE!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  MATCHING_ATTACHMENT!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  OPPORTUNITY_ATTACHMENT!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  IM_MEDIA!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  ORG_INVOICE!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  GEAR_MODEL_3D!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  COMMUNITY_IMAGE!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  PRACTICE_VIDEO!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  HOMEWORK_IMAGE!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  HOMEWORK_MEDIA!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  CLOUD_BAND_MEDIA!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  HOMEWORK_FEEDBACK!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  YEARBOOK_COVER!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  VERIFICATION_EVIDENCE!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  AVATAR!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  REGISTRATION_ATTACHMENT!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  CONTENT_IMAGE!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  BANNER_IMAGE!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  QR_CODE!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  DOCUMENT!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  RESULT_IMPORT!: UploadLimitSettingDto;
  @ApiProperty({ type: UploadLimitSettingDto })
  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => UploadLimitSettingDto)
  REGISTRATION_DOCUMENT!: UploadLimitSettingDto;
}
export class NotificationSettingDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: {
      type: 'array',
      items: { type: 'string', enum: ['EMAIL', 'INBOX', 'SMS'] },
    },
  })
  @IsObject()
  channels!: Record<string, ('EMAIL' | 'INBOX' | 'SMS')[]>;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'string' } })
  @IsObject()
  smsLocaleByCallingCode!: Record<string, string>;
}
export class RetentionSettingDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 36500 })
  @IsInt()
  @Min(1)
  @Max(36500)
  verificationLogDays!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 36500 })
  @IsInt()
  @Min(1)
  @Max(36500)
  auditLogDays!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 36500 })
  @IsInt()
  @Min(1)
  @Max(36500)
  pendingUploadHours!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 36500 })
  @IsInt()
  @Min(1)
  @Max(36500)
  notificationDays!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 36500 })
  @IsInt()
  @Min(1)
  @Max(36500)
  voteIpDaysAfterEnd!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 36500 })
  @IsInt()
  @Min(1)
  @Max(36500)
  transactionPiiYears!: number;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 36500 })
  @IsInt()
  @Min(1)
  @Max(36500)
  fxSnapshotDays!: number;
}
export class ModerationSettingDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(0)
  @ArrayMaxSize(10000)
  @ArrayUnique()
  @IsString({ each: true })
  @Length(1, 100, { each: true })
  sensitiveWords!: string[];
}
export const SETTING_TYPES = {
  homeHero: HomeHeroSettingDto,
  'app.basic': AppBasicSettingDto,
  'site.basic': SiteBasicSettingDto,
  'site.contact': SiteContactSettingDto,
  'site.icp': SiteIcpSettingDto,
  'site.seo': SiteSeoSettingDto,
  features: FeaturesSettingDto,
  'auth.policy': AuthPolicySettingDto,
  'sms.limits': SmsLimitsSettingDto,
  'email.limits': EmailLimitsSettingDto,
  'captcha.scenes': CaptchaSettingDto,
  'i18n.config': I18nSettingDto,
  'fx.config': FxSettingDto,
  'order.config': OrderSettingDto,
  'registration.config': RegistrationSettingDto,
  'membership.config': MembershipSettingDto,
  'message.config': MessageSettingDto,
  'vote.config': VoteSettingDto,
  'ranking.config': RankingSettingDto,
  'upload.limits': UploadLimitsSettingDto,
  'notification.config': NotificationSettingDto,
  'retention.config': RetentionSettingDto,
  'moderation.config': ModerationSettingDto,
};
const valueSchema = {
  anyOf: [
    ...Object.values(SETTING_TYPES).map((c) => ({ $ref: getSchemaPath(c) })),
    { type: 'array' as const, items: { $ref: getSchemaPath(SocialSettingItemDto) } },
  ],
};
@ApiExtraModels(...Object.values(SETTING_TYPES), SocialSettingItemDto)
export class SettingWriteDto {
  @ApiPropertyOptional({
    enum: [2],
    description:
      'Explicit support for location-aware social settings, including removing all accounts.',
  })
  @ValidateIf((_o, v) => v !== undefined)
  @IsIn([2])
  socialFormat?: 2;

  @ApiProperty({ type: 'integer', minimum: 0 }) @IsInt() @Min(0) version!: number;
  @ApiProperty(valueSchema) @IsDefined() value!: unknown;
}
@ApiExtraModels(...Object.values(SETTING_TYPES), SocialSettingItemDto)
export class AdminSettingDto {
  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: { type: 'string' },
    description:
      'Public media URLs for the selected social logos and QR codes, including hidden drafts.',
  })
  imageUrls?: Record<string, string>;

  @ApiProperty() key!: string;
  @ApiProperty(valueSchema) value!: unknown;
  @ApiProperty({ type: 'integer' }) version!: number;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
}
