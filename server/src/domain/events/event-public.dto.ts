import { ApiProperty } from '@nestjs/swagger';
import { ImageDto } from '../auth/user-response.dto';
import { I18nInfoDto, ContentCountryDto, PriceViewDto, SeoViewDto } from '../content/shared.dto';
import { CustomerServiceItemDto } from '../content/customer-services.dto';
import { ArticleCardDto } from '../content/article.dto';
import { EVENT_PHASES, REGISTRATION_STATES } from './event.dto';
export class EventCardDto extends I18nInfoDto {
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
  @ApiProperty({ enum: ['CONTACT', 'ONLINE'] }) registrationMode!: string;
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
}
export class EventScheduleViewDto {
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
  @ApiProperty({
    type: 'array',
    items: { type: 'object' },
    maxItems: 0,
    description: 'Empty until P3',
  })
  works!: never[];
  @ApiProperty({ type: SeoViewDto }) seo!: SeoViewDto;
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
export class SeasonQuarterDto {
  @ApiProperty({ type: 'integer', minimum: 1, maximum: 4 }) quarter!: number;
  @ApiProperty({ type: [EventCardDto] }) events!: EventCardDto[];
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
}
