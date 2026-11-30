import { ApiProperty, ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
import { PublicContentQueryDto } from '../content/shared.dto';
import { ImageDto } from '../auth/user-response.dto';
import { CategoryRefDto } from '../content/article.dto';
export const GRAPH_SEARCH_TYPES = ['TEAM', 'SHOW', 'PERSON', 'ORG'] as const;
export const SEARCH_TYPES = [
  'ARTICLE',
  'EVENT',
  'PRODUCT',
  'EXPERT',
  ...GRAPH_SEARCH_TYPES,
] as const;
export type SearchType = (typeof SEARCH_TYPES)[number];
export const LEARN_SEARCH_TYPES = [
  'COURSE',
  'LESSON',
  'QUESTION',
  'TEAM',
  'PERSON',
  'ORG',
  'GEAR',
] as const;
export type LearnSearchType = (typeof LEARN_SEARCH_TYPES)[number];
export const ALL_SEARCH_TYPES = [...new Set([...SEARCH_TYPES, ...LEARN_SEARCH_TYPES])];
export class SearchQueryDto extends OmitType(PublicContentQueryDto, ['sort'] as const) {
  @ApiProperty()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 50)
  q!: string;
  @ApiPropertyOptional({ enum: ['web', 'learn'], default: 'web' })
  @IsOptional()
  @IsIn(['web', 'learn'])
  scope?: 'web' | 'learn';
  @ApiPropertyOptional({ enum: ALL_SEARCH_TYPES }) @IsOptional() @IsIn(ALL_SEARCH_TYPES) type?:
    SearchType | LearnSearchType;
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(/^[A-Z][A-Z0-9_]{0,29}(?:,[A-Z][A-Z0-9_]{0,29})*$/)
  @Length(1, 500)
  category?: string;
}
export class SearchHighlightDto {
  @ApiPropertyOptional() title?: string;
  @ApiPropertyOptional() summary?: string;
}
export class SearchItemDto {
  @ApiProperty({ enum: ALL_SEARCH_TYPES }) type!: SearchType | LearnSearchType;
  @ApiPropertyOptional({ description: '学堂详情链接；暂无学堂详情的公开档案使用现有官网地址' })
  learnHref?: string;
  @ApiProperty() id!: string;
  @ApiProperty() slug!: string;
  @ApiProperty() title!: string;
  @ApiProperty() summary!: string;
  @ApiProperty({ type: SearchHighlightDto }) highlight!: SearchHighlightDto;
  @ApiProperty({ type: CategoryRefDto, nullable: true }) category!: CategoryRefDto | null;
  @ApiProperty({ type: String, format: 'date-time', nullable: true }) date!: string | null;
  @ApiProperty({ type: ImageDto, nullable: true }) cover!: ImageDto | null;
  @ApiProperty() isFallback!: boolean;
}
export class SearchFacetsDto {
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } }) types!: Record<
    string,
    number
  >;
  @ApiProperty({ type: 'object', additionalProperties: { type: 'integer' } }) categories!: Record<
    string,
    number
  >;
}
export class SearchResultDto {
  @ApiPropertyOptional({
    description:
      '仅 scope=learn：候选超过每类 300 条时为 true，建议缩小关键词；total/facets 为当前可见候选数',
  })
  truncated?: boolean;
  @ApiProperty({ type: [SearchItemDto] }) items!: SearchItemDto[];
  @ApiProperty({ type: 'integer' }) total!: number;
  @ApiProperty({ type: 'integer' }) page!: number;
  @ApiProperty({ type: 'integer' }) pageSize!: number;
  @ApiProperty({ type: SearchFacetsDto }) facets!: SearchFacetsDto;
}
export class SearchJobDto {
  @ApiProperty() jobId!: string;
}
