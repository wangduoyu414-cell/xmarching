import { HomeContentDoorsDto } from './home-content.dto';
import { RankingEntryDto } from '../results/ranking.dto';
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
import { HomeHeroDto } from './home-hero.dto';
export class HomeVoteDto {
  @ApiProperty() id!: string;
  @ApiProperty() title!: string;
  @ApiProperty() phase!: string;
  @ApiProperty({ type: String, format: 'date-time' }) endAt!: Date;
}
export class HomeViewDto {
  @ApiProperty({ type: HomeContentDoorsDto }) contentDoors!: HomeContentDoorsDto;
  @ApiProperty({ type: HomeHeroDto, nullable: true }) hero!: HomeHeroDto | null;
  @ApiProperty({ type: [BannerItemDto] }) banners!: BannerItemDto[];
  @ApiProperty({ type: [EventCardDto] }) upcomingEvents!: EventCardDto[];
  @ApiProperty({ type: [ArticleCardDto] }) latestNews!: ArticleCardDto[];
  @ApiProperty({ type: [ArticleCardDto] }) latestLearning!: ArticleCardDto[];
  @ApiProperty({ type: [ExpertCardDto] }) featuredExperts!: ExpertCardDto[];
  @ApiProperty({ type: [AboutStatItemDto] }) stats!: AboutStatItemDto[];
  @ApiProperty({ type: [PartnerItemDto] }) partners!: PartnerItemDto[];
  @ApiProperty({ type: [WorkCardDto] }) featuredWorks!: WorkCardDto[];
  @ApiProperty({ type: HomeVoteDto, nullable: true }) currentVote!: HomeVoteDto | null;
  @ApiProperty({ type: [RankingEntryDto] }) topRanking!: RankingEntryDto[];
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
