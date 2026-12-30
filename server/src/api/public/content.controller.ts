import { Controller, Header, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiOperation, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';
import { Public } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { TaggedCache } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { Articles } from '../../domain/content/articles';
import { ArticleCategories } from '../../domain/content/categories';
import { Pages } from '../../domain/content/pages';
import { CustomerServices } from '../../domain/content/customer-services';
import {
  CustomerServicesQueryDto,
  CustomerServiceItemDto,
} from '../../domain/content/customer-services.dto';
import {
  ArticleQueryDto,
  ArticleCategoryQueryDto,
  ArticleCardDto,
  ArticleDetailDto,
  CategoryRefDto,
} from '../../domain/content/article.dto';
import { PageViewDto } from '../../domain/content/page.dto';
import { SiteQuery } from './site.controller';
export class PublicPageQueryDto extends SiteQuery {
  @ApiPropertyOptional({ type: 'integer', minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version?: number;
}
@ApiTags('Content')
@Public()
@Controller('api/v1')
export class ContentController {
  constructor(
    private readonly articles: Articles,
    private readonly categories: ArticleCategories,
    private readonly pages: Pages,
    private readonly cs: CustomerServices,
    private readonly settings: Settings,
    private readonly cache: TaggedCache,
  ) {}
  @Get('article-categories')
  @ApiDataResponse(CategoryRefDto, { array: true })
  async categoriesList(@Query() q: ArticleCategoryQueryDto, @Req() req: HttpRequest) {
    return this.categories.publicList(q.channel, await this.settings.language(req));
  }
  @Get('articles')
  @ApiDataResponse(ArticleCardDto, { page: true })
  async articlesList(@Query() q: ArticleQueryDto, @Req() req: HttpRequest) {
    return this.articles.list(q, await this.settings.language(req), Boolean(req.principal));
  }
  @Get('articles/:slug')
  @ApiDataResponse(ArticleDetailDto)
  async article(@Param('slug') slug: string, @Query() _q: SiteQuery, @Req() req: HttpRequest) {
    return this.articles.detail(slug, await this.settings.language(req), Boolean(req.principal));
  }
  @Post('articles/:slug/views')
  @HttpCode(204)
  @ApiEmptyResponse()
  @ApiOperation({
    summary: 'Record a browser visit to a published article',
    description:
      'Call from the browser after displaying an article, never during SSR, prefetch or preview. Deduplicated per article for 30 minutes by authenticated user, otherwise device ID, otherwise IP. GET detail does not count visits.',
  })
  @ApiHeader({
    name: 'X-Device-Id',
    required: false,
    description: 'Reuse the existing browser device ID. Missing or invalid values fall back to IP.',
    schema: { type: 'string', pattern: '^[A-Za-z0-9._-]{1,64}$', maxLength: 64 },
  })
  async articleView(@Param('slug') slug: string, @Req() req: HttpRequest) {
    const device = req.get('x-device-id');
    const viewer = req.principal
      ? 'user:' + req.principal.id
      : device && /^[A-Za-z0-9._-]{1,64}$/.test(device)
        ? 'device:' + device
        : 'ip:' + req.ip;
    await this.articles.recordView(slug, viewer);
  }
  @Get('pages/:key')
  @ApiDataResponse(PageViewDto)
  async page(@Param('key') key: string, @Query() q: PublicPageQueryDto, @Req() req: HttpRequest) {
    const lang = await this.settings.language(req),
      load = () => this.pages.publicView(key, lang, q.version);
    return req.principal
      ? load()
      : this.cache.remember('/pages/' + key, q, lang, ['pages', 'page:' + key], 60, load);
  }
  @Get('customer-services')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(CustomerServiceItemDto, { array: true })
  async customerServices(@Query() q: CustomerServicesQueryDto, @Req() req: HttpRequest) {
    return this.cs.publicList(q, await this.settings.language(req), req.principal);
  }
}
