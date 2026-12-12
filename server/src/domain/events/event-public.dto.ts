import { SponsorDto } from '../ecosystem/sponsors.dto';
import { WorkCardDto } from '../review/review.dto';
import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';
import { ImageDto } from '../auth/user-response.dto';
import { I18nInfoDto, ContentCountryDto, PriceViewDto, SeoViewDto } from '../content/shared.dto';
import { CustomerServiceItemDto } from '../content/customer-services.dto';
import { ArticleCardDto } from '../content/article.dto';
import {
  EVENT_ALLIANCE_ROLES,
  EVENT_DATE_PRECISIONS,
  EVENT_PHASES,
  REGISTRATION_MODES,
  REGISTRATION_STATES,
} from './event.dto';
export class EventCardDto extends I18nInfoDto {
  @ApiPropertyOptional({ type: SponsorDto, nullable: true }) sponsor?: SponsorDto | null;
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty() summary!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiProperty({ type: String, format: 'date-time' }) startAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) endAt!: Date;
  @ApiProperty() timezone!: string;
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 4 }) quarter!: number;
  @ApiProperty({ type: ContentCountryDto }) country!: ContentCountryDto;
  @ApiProperty() city!: string;
  @ApiProperty({ enum: EVENT_PHASES }) phase!: string;
  @ApiProperty({ enum: REGISTRATION_MODES }) registrationMode!: string;
  @ApiProperty({ enum: EVENT_ALLIANCE_ROLES }) allianceRole!: string;
  @ApiProperty({ description: '主办方（收录的外部赛事）' }) organizer!: string;
  @ApiProperty({ type: String, nullable: true }) officialUrl!: string | null;
  @ApiProperty({ enum: EVENT_DATE_PRECISIONS }) datePrecision!: string;
  @ApiProperty({ enum: REGISTRATION_STATES }) registrationStatus!: string;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  registrationOpensAt!: Date | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true })
  registrationClosesAt!: Date | null;
  @ApiProperty({ type: PriceViewDto, nullable: true }) price!: PriceViewDto | null;
  @ApiProperty({ enum: ['PER_TEAM', 'PER_PERSON'] }) feeUnit!: string;
  @ApiProperty() featured!: boolean;
}
export class EventVenueViewDto {
  @ApiProperty() name!: string;
  @ApiProperty() address!: string;
  @ApiProperty({ type: Number, nullable: true }) lat!: number | null;
  @ApiProperty({ type: Number, nullable: true }) lng!: number | null;
}
export class EventDivisionViewDto {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: PriceViewDto, nullable: true }) price!: PriceViewDto | null;
}
export class EventTeamRefDto {
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: ImageDto, nullable: true }) logo!: ImageDto | null;
  @ApiProperty() countryCode!: string;
}
export class EventScheduleViewDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({ type: String, format: 'date-time' }) startAt!: Date;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) endAt!: Date | null;
  @ApiProperty() title!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: EventTeamRefDto, nullable: true }) team!: EventTeamRefDto | null;
}
export class EventPhotoDto extends ImageDto {
  @ApiProperty() caption!: string;
}
export class EventDocumentDto {
  @ApiProperty() id!: string;
  @ApiProperty() url!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: 'integer' }) size!: number;
  @ApiProperty() mime!: string;
  @ApiProperty() caption!: string;
}
export class EventSeasonRefDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: 'integer' }) year!: number;
  @ApiProperty() name!: string;
}
export class EventDetailDto extends EventCardDto {
  @ApiProperty() description!: string;
  @ApiProperty({ type: EventVenueViewDto }) venue!: EventVenueViewDto;
  @ApiProperty({ type: String, nullable: true }) mapUrl!: string | null;
  @ApiProperty({ type: [EventDivisionViewDto] }) divisions!: EventDivisionViewDto[];
  @ApiProperty() feeNote!: string;
  @ApiProperty({ type: Number, nullable: true }) memberDiscountRate!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) quota!: number | null;
  @ApiProperty({ type: 'integer', nullable: true }) remainingQuota!: number | null;
  @ApiProperty() allowInvitationLetter!: boolean;
  @ApiProperty() notes!: string;
  @ApiProperty({ type: [EventScheduleViewDto] }) scheduleItems!: EventScheduleViewDto[];
  @ApiProperty({ type: [EventPhotoDto] }) gallery!: EventPhotoDto[];
  @ApiProperty({ type: [EventDocumentDto] }) documents!: EventDocumentDto[];
  @ApiProperty({ type: EventSeasonRefDto }) season!: EventSeasonRefDto;
  @ApiProperty({ type: [CustomerServiceItemDto] }) customerServices!: CustomerServiceItemDto[];
  @ApiProperty({ type: [ArticleCardDto] }) relatedArticles!: ArticleCardDto[];
  @ApiProperty({ type: [WorkCardDto] }) works!: WorkCardDto[];
  @ApiProperty({ type: SeoViewDto }) seo!: SeoViewDto;
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
export class SeasonQuarterDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 4 }) quarter!: number;
  @ApiProperty({ type: [EventCardDto] }) events!: EventCardDto[];
}
export class SeasonDocumentViewDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() url!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ type: 'integer' }) size!: number;
  @ApiProperty() mime!: string;
}
export class SeasonLinkDto {
  @ApiProperty({ type: 'integer' }) year!: number;
  @ApiProperty() name!: string;
  @ApiProperty() isCurrent!: boolean;
}
export class SeasonViewDto extends I18nInfoDto {
  @ApiProperty() id!: string;
  @ApiProperty({ type: 'integer' }) year!: number;
  @ApiProperty() name!: string;
  @ApiProperty() isCurrent!: boolean;
  @ApiProperty() notice!: string;
  @ApiProperty() scheduleNote!: string;
  @ApiProperty({ type: [SeasonQuarterDto] }) quarters!: SeasonQuarterDto[];
  @ApiProperty({ type: [CustomerServiceItemDto] }) registrationContacts!: CustomerServiceItemDto[];
  @ApiProperty({ type: [SeasonDocumentViewDto], description: '章程、年度规划等赛季文件' })
  documents!: SeasonDocumentViewDto[];
  @ApiProperty({ type: [SeasonLinkDto], description: '全部已发布赛季，最新在前' })
  seasons!: SeasonLinkDto[];
  @ApiProperty({ description: '本季还没有确定到日的赛事时为 true（筹备中）' })
  planning!: boolean;
}
