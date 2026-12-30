import { SOCIAL_PLACEMENTS, type SocialPlacement } from './social';
import { ApiProperty } from '@nestjs/swagger';
import { ConsentReqDto, ImageDto } from '../auth/user-response.dto';
export class HealthDto {
  @ApiProperty({ enum: ['ok', 'error'] }) status!: string;
  @ApiProperty({ enum: ['ok', 'error'] }) db!: string;
  @ApiProperty({ enum: ['ok', 'error'] }) redis!: string;
  @ApiProperty({ enum: ['ok', 'error'] }) search!: string;
  @ApiProperty({ enum: ['ok', 'error'] }) storage!: string;
}
export class SiteLocaleDto {
  @ApiProperty() code!: string;
  @ApiProperty() nativeName!: string;
  @ApiProperty() englishName!: string;
  @ApiProperty({ enum: ['LTR', 'RTL'] }) direction!: string;
  @ApiProperty() defaultCurrency!: string;
}
export class SiteCurrencyDto {
  @ApiProperty() code!: string;
  @ApiProperty() symbol!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: 'integer' }) exponent!: number;
}
export class SiteShopDto {
  @ApiProperty({ enum: ['CONTACT_ONLY', 'OFFLINE_CONFIRM', 'ONLINE_PAYMENT'] }) orderMode!: string;
}
export class SiteContactDto {
  @ApiProperty() email!: string;
  @ApiProperty() phone!: string;
  @ApiProperty() address!: string;
}
export class SiteSocialDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, nullable: true }) label!: string | null;
  @ApiProperty({ type: ImageDto, nullable: true }) icon!: ImageDto | null;
  @ApiProperty({ enum: [...SOCIAL_PLACEMENTS], isArray: true }) placements!: SocialPlacement[];

  @ApiProperty({ type: String, nullable: true }) accountName!: string | null;
  @ApiProperty() platform!: string;
  @ApiProperty({ type: String, nullable: true }) url!: string | null;
  @ApiProperty({ type: ImageDto, nullable: true }) qr!: ImageDto | null;
}
export class SiteIcpDto {
  @ApiProperty() icpNumber!: string;
  @ApiProperty() icpUrl!: string;
  @ApiProperty() policeNumber!: string;
  @ApiProperty() policeUrl!: string;
}
export class SiteSeoDto {
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty() keywords!: string;
}
export class CurrentSeasonDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: 'integer' }) year!: number;
  @ApiProperty() name!: string;
}
export class SiteLegalDto {
  @ApiProperty({ type: [String] }) bindingLocales!: string[];
}
export class SiteAuthDto {
  @ApiProperty() studentRegistrationEnabled!: boolean;
  @ApiProperty({ type: 'integer' }) minorAgeThreshold!: number;
  @ApiProperty({ enum: ['BLOCK', 'GUARDIAN_DECLARATION'] }) minorPolicy!: string;
  @ApiProperty({ type: 'integer' }) passwordMinLength!: number;
  @ApiProperty({
    oneOf: [
      { type: 'string', enum: ['*'] },
      { type: 'array', items: { type: 'string' } },
    ],
  })
  allowedSmsCallingCodes!: '*' | string[];
}
export class SiteCaptchaDto {
  @ApiProperty({ enum: ['MOCK', 'TURNSTILE'] }) provider!: 'MOCK' | 'TURNSTILE';
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Public widget sitekey. Never the server secret.',
  })
  siteKey!: string | null;
}
export class CountryDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() callingCode!: string;
}
export class SiteConfigDto {
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) logo!: ImageDto | null;
  @ApiProperty({ type: ImageDto, nullable: true }) favicon!: ImageDto | null;
  @ApiProperty({ type: SiteContactDto }) contact!: SiteContactDto;
  @ApiProperty({ type: [SiteSocialDto] }) social!: SiteSocialDto[];
  @ApiProperty({ type: SiteIcpDto }) icp!: SiteIcpDto;
  @ApiProperty({ type: SiteSeoDto }) seo!: SiteSeoDto;
  @ApiProperty({ type: CurrentSeasonDto, nullable: true }) currentSeason!: CurrentSeasonDto | null;
  @ApiProperty({ type: SiteLegalDto }) legal!: SiteLegalDto;
  @ApiProperty({ type: SiteAuthDto }) auth!: SiteAuthDto;
  @ApiProperty() wechatShare!: boolean;
  @ApiProperty({ type: SiteCaptchaDto }) captcha!: SiteCaptchaDto;
  @ApiProperty({ type: [String] }) publicPageKeys!: string[];
  @ApiProperty({ type: [ConsentReqDto] }) registrationConsents!: ConsentReqDto[];
  @ApiProperty({ type: [ConsentReqDto] }) membershipConsents!: ConsentReqDto[];
  @ApiProperty({ type: ConsentReqDto, nullable: true }) guardianConsent!: ConsentReqDto | null;
  @ApiProperty() defaultLocale!: string;
  @ApiProperty({ type: [SiteLocaleDto] }) locales!: SiteLocaleDto[];
  @ApiProperty({ type: [SiteCurrencyDto] }) currencies!: SiteCurrencyDto[];
  @ApiProperty({ type: 'object', additionalProperties: { type: 'boolean' } }) features!: Record<
    string,
    boolean
  >;
  @ApiProperty({ type: SiteShopDto }) shop!: SiteShopDto;
}
