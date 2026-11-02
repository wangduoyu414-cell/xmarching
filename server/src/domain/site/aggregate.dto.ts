import { WorkCardDto } from '../review/review.dto';
import { ApiProperty } from '@nestjs/swagger';
import {
  BannerItemDto,
  PartnerItemDto,
  ExpertCardDto,
  AboutStatItemDto,
} from '../content/catalog-public.dto';
import { ArticleCardDto } from '../content/article.dto';
import { EventCardDto } from '../events/event-public.dto';
export class HomeViewDto {
  @ApiProperty({ type: [BannerItemDto] }) banners!: BannerItemDto[];
  @ApiProperty({ type: [EventCardDto] }) upcomingEvents!: EventCardDto[];
  @ApiProperty({ type: [ArticleCardDto] }) latestNews!: ArticleCardDto[];
  @ApiProperty({ type: [ArticleCardDto] }) latestLearning!: ArticleCardDto[];
  @ApiProperty({ type: [ExpertCardDto] }) featuredExperts!: ExpertCardDto[];
  @ApiProperty({ type: [AboutStatItemDto] }) stats!: AboutStatItemDto[];
  @ApiProperty({ type: [PartnerItemDto] }) partners!: PartnerItemDto[];
  @ApiProperty({ type: [WorkCardDto] }) featuredWorks!: WorkCardDto[];
  @ApiProperty({ type: 'object', nullable: true, additionalProperties: false, enum: [null] })
  currentVote!: null;
  @ApiProperty({ type: 'array', items: { type: 'object' }, maxItems: 0 }) topRanking!: never[];
}
export const SITEMAP_TYPES = [
  'EVENT',
  'ARTICLE',
  'PRODUCT',
  'BASE',
  'EXPERT',
  'PAGE',
  'WORK',
  'TEAM',
  'SEASON',
] as const;
export class SitemapEntryDto {
  @ApiProperty({ enum: SITEMAP_TYPES }) type!: (typeof SITEMAP_TYPES)[number];
  @ApiProperty() key!: string;
  @ApiProperty({ type: String, format: 'date-time' }) updatedAt!: Date;
  @ApiProperty({ type: [String] }) availableLocales!: string[];
}
