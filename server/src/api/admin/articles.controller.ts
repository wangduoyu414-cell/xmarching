import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Articles } from '../../domain/content/articles';
import { ArticleCategories } from '../../domain/content/categories';
import { ContentSortDto } from '../../domain/content/shared.dto';
import {
  AdminArticleDto,
  AdminArticleQueryDto,
  ArticleInputDto,
  ArticlePatchDto,
  ArticlePublishDto,
  AdminArticleCategoryDto,
  ArticleCategoryInputDto,
  ArticleCategoryPatchDto,
  CategoryQueryDto,
} from '../../domain/content/article.dto';
@ApiTags('Article administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/articles')
export class AdminArticlesController {
  constructor(private readonly articles: Articles) {}
  @Get()
  @RequirePermissions('article:read')
  @ApiDataResponse(AdminArticleDto, { page: true })
  list(@Query() q: AdminArticleQueryDto) {
    return this.articles.adminList(q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('article:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.articles.sort(input.items, auditActor(req));
  }
  @Get(':id')
  @RequirePermissions('article:read')
  @ApiDataResponse(AdminArticleDto)
  detail(@Param('id') id: string) {
    return this.articles.adminDetail(id);
  }
  @Post()
  @RequirePermissions('article:write')
  @ApiDataResponse(AdminArticleDto, { status: 201 })
  create(@Body() input: ArticleInputDto, @Req() req: HttpRequest) {
    return this.articles.save(input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequirePermissions('article:write')
  @ApiDataResponse(AdminArticleDto)
  update(@Param('id') id: string, @Body() input: ArticlePatchDto, @Req() req: HttpRequest) {
    return this.articles.save(input, req.principal!, auditActor(req), id);
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('article:publish')
  @ApiDataResponse(AdminArticleDto)
  publish(@Param('id') id: string, @Body() input: ArticlePublishDto, @Req() req: HttpRequest) {
    return this.articles.publish(id, input.scheduledAt, auditActor(req));
  }
  @Post(':id/offline')
  @HttpCode(200)
  @RequirePermissions('article:publish')
  @ApiDataResponse(AdminArticleDto)
  offline(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.articles.action(id, 'offline', auditActor(req));
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('article:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.articles.action(id, 'delete', auditActor(req));
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('article:write')
  @ApiDataResponse(AdminArticleDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.articles.action(id, 'restore', auditActor(req));
  }
}
@ApiTags('Article categories')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/article-categories')
export class AdminArticleCategoriesController {
  constructor(private readonly categories: ArticleCategories) {}
  @Get()
  @RequirePermissions('article:read')
  @ApiDataResponse(AdminArticleCategoryDto, { page: true })
  list(@Query() q: CategoryQueryDto) {
    return this.categories.list(q);
  }
  @Put('sort')
  @HttpCode(204)
  @RequirePermissions('article:write')
  @ApiEmptyResponse()
  sort(@Body() input: ContentSortDto, @Req() req: HttpRequest) {
    return this.categories.sort(input.items, auditActor(req));
  }
  @Get(':code')
  @RequirePermissions('article:read')
  @ApiDataResponse(AdminArticleCategoryDto)
  detail(@Param('code') code: string) {
    return this.categories.detail(code);
  }
  @Post()
  @RequirePermissions('article:write')
  @ApiDataResponse(AdminArticleCategoryDto, { status: 201 })
  create(@Body() input: ArticleCategoryInputDto, @Req() req: HttpRequest) {
    return this.categories.save(input, auditActor(req));
  }
  @Patch(':code')
  @RequirePermissions('article:write')
  @ApiDataResponse(AdminArticleCategoryDto)
  update(
    @Param('code') code: string,
    @Body() input: ArticleCategoryPatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.categories.save(input, auditActor(req), code);
  }
  @Delete(':code')
  @HttpCode(204)
  @RequirePermissions('article:write')
  @ApiEmptyResponse()
  remove(@Param('code') code: string, @Req() req: HttpRequest) {
    return this.categories.remove(code, auditActor(req));
  }
}
