import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { ImageDto } from '../auth/user-response.dto';
import { ContentCountryDto, I18nInfoDto, PublicContentQueryDto } from './shared.dto';
import { PageViewDto } from './page.dto';
import { BANNER_LINK_TYPES } from './catalog.dto';
export class BannerPublicQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(1, 35) lang?: string;
  @ApiPropertyOptional({ enum: ['HOME_HERO'], default: 'HOME_HERO' })
  @IsIn(['HOME_HERO'])
  position = 'HOME_HERO';
}
export class ExpertPublicQueryDto extends PublicContentQueryDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z][A-Z0-9_]{0,29}$/)
  specialty?: string;
  @ApiPropertyOptional({ type: Boolean })
  @IsOptional()
  @Transform(({ value }) => (value === 'true' ? true : value === 'false' ? false : value))
  @IsBoolean()
  featured?: boolean;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z]{2}$/) country?: string;
}
export class BannerLinkDto {
  @ApiProperty({ enum: BANNER_LINK_TYPES }) type!: string;
  @ApiProperty({ type: String, nullable: true }) target!: string | null;
  @ApiProperty() openInNewTab!: boolean;
}
export class BannerItemDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() subtitle!: string;
  @ApiProperty({ type: ImageDto }) imagePc!: ImageDto;
  @ApiProperty({ type: ImageDto }) imageMobile!: ImageDto;
  @ApiProperty({ type: BannerLinkDto }) link!: BannerLinkDto;
}
export class PartnerItemDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto }) logo!: ImageDto;
  @ApiProperty({ type: String, nullable: true }) url!: string | null;
}
export class AboutStatItemDto {
  @ApiProperty() label!: string;
  @ApiProperty() value!: string;
}
export class BaseCardDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty() region!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiProperty() summary!: string;
}
export class BaseDetailDto extends BaseCardDto {
  @ApiProperty() content!: string;
  @ApiProperty({ type: [ImageDto] }) gallery!: ImageDto[];
  @ApiProperty() address!: string;
  @ApiProperty({ type: Number, nullable: true }) lat!: number | null;
  @ApiProperty({ type: Number, nullable: true }) lng!: number | null;
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
export class LeaderItemDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) avatar!: ImageDto | null;
  @ApiProperty({ type: ContentCountryDto }) country!: ContentCountryDto;
  @ApiProperty() position!: string;
  @ApiProperty() positionLabel!: string;
  @ApiProperty({ description: '省份或地区，例如“浙江”' }) region!: string;
  @ApiProperty({ type: String, nullable: true, description: 'ISO 3166-2 地区码，例如 CN-ZJ' })
  regionCode!: string | null;
  @ApiProperty() bio!: string;
}
export class SpecialtyItemDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
}
export class SpecialtyOptionDto extends SpecialtyItemDto {
  @ApiProperty({ description: '是否为在线学习的课程方向' }) track!: boolean;
}
export class ExpertCardDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto }) photo!: ImageDto;
  @ApiProperty({ type: ContentCountryDto }) country!: ContentCountryDto;
  @ApiProperty() city!: string;
  @ApiProperty({ type: [SpecialtyItemDto] }) specialties!: SpecialtyItemDto[];
  @ApiProperty() title!: string;
  @ApiProperty() featured!: boolean;
}
export class ExpertDetailDto extends ExpertCardDto {
  @ApiProperty() bio!: string;
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
export class ExpertPointPersonDto {
  @ApiProperty() id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto }) photo!: ImageDto;
}
export class ExpertPointDto {
  @ApiProperty({ type: ContentCountryDto }) country!: ContentCountryDto;
  @ApiProperty() city!: string;
  @ApiProperty() lat!: number;
  @ApiProperty() lng!: number;
  @ApiProperty({ type: 'integer' }) count!: number;
  @ApiProperty({ type: [ExpertPointPersonDto] }) experts!: ExpertPointPersonDto[];
}
export class ExpertDistributionDto {
  @ApiProperty({ type: 'integer' }) totalExperts!: number;
  @ApiProperty({ type: 'integer' }) totalCountries!: number;
  @ApiProperty({ type: [ExpertPointDto] }) points!: ExpertPointDto[];
}
export class AboutViewDto {
  @ApiProperty({ type: PageViewDto, nullable: true }) intro!: PageViewDto | null;
  @ApiProperty({ type: [AboutStatItemDto] }) stats!: AboutStatItemDto[];
  @ApiProperty({ type: [BaseCardDto] }) bases!: BaseCardDto[];
  @ApiProperty({ type: [LeaderItemDto] }) leaders!: LeaderItemDto[];
}
