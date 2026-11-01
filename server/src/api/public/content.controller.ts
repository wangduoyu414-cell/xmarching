import { Controller, Get, Param, Query, Req } from '@nestjs/common';
import { ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Min } from 'class-validator';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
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
  async categoriesList(@Query() q: ArticleQueryDto, @Req() req: HttpRequest) {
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
    return this.articles.detail(
      slug,
      await this.settings.language(req),
      req.principal ? 'user:' + req.principal.id : 'ip:' + req.ip,
      Boolean(req.principal),
    );
  }
  @Get('pages/:key')
  @ApiDataResponse(PageViewDto)
  async page(@Param('key') key: string, @Query() q: PublicPageQueryDto, @Req() req: HttpRequest) {
    const lang = await this.settings.language(req),
      load = () => this.pages.publicView(key, lang, q.version);
    return req.principal
      ? load()
      : this.cache.remember('/pages/' + key, q, lang, ['pages', 'page:' + key], 300, load);
  }
  @Get('customer-services')
  @ApiDataResponse(CustomerServiceItemDto, { array: true })
  async customerServices(@Query() q: CustomerServicesQueryDto, @Req() req: HttpRequest) {
    return this.cs.list(q.scene, await this.settings.language(req));
  }
}
