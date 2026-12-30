import {
  ArticleVersionDto,
  EditorialLocaleDto,
  EditorialReviewDto,
  EditorialStateDto,
  EditorialVersionDto,
} from '../../domain/content/editorial.dto';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ArticleSyncDto } from '../../domain/content/article-dispatch';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions, RequireAnyPermissions } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import {
  CampExamples,
  ExamplesViewDto,
  ExamplesInputDto,
} from '../../domain/content/camp-examples';
import { NewsRevisions, webEditor } from '../../domain/content/news-revisions';
import {
  NewsPreviewDto,
  NewsSelectionDto,
  NewsPreviewResultDto,
  NewsReceiptDto,
} from '../../domain/content/news-revisions.dto';
import { Articles } from '../../domain/content/articles';
import { ArticleCategories } from '../../domain/content/categories';
import { ContentSortDto } from '../../domain/content/shared.dto';
import {
  AdminArticleDto,
  AdminArticleQueryDto,
  ArticleInputDto,
  ArticlePatchDto,
  ArticlePublishDto,
  ArticleOfflineDto,
  AdminArticleCategoryDto,
  ArticleCategoryInputDto,
  ArticleCategoryPatchDto,
  CategoryQueryDto,
  ArticleDraftSaveDto,
  ArticleDraftVersionDto,
  ArticleDraftViewDto,
} from '../../domain/content/article.dto';
@ApiTags('Article administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/articles')
export class AdminArticlesController {
  constructor(
    private readonly articles: Articles,
    private readonly revisions: NewsRevisions,
    private readonly examples: CampExamples,
  ) {}
  @Get('sync-issues')
  @RequirePermissions('article:read', 'article:publish')
  @ApiDataResponse(ArticleSyncDto, { array: true })
  syncIssues() {
    return this.articles.syncIssues();
  }
  @Post(':id/sync-issues/:version')
  @HttpCode(204)
  @RequirePermissions('article:read', 'article:publish')
  @ApiEmptyResponse()
  syncRetry(
    @Param('id') id: string,
    @Param('version', ParseIntPipe) version: number,
    @Req() req: HttpRequest,
  ) {
    return this.articles.syncRetry(id, version, auditActor(req));
  }
  @Get('placements/camp-examples')
  @RequirePermissions('article:read', 'article:publish')
  @ApiDataResponse(ExamplesViewDto)
  getExamples() {
    return this.examples.view();
  }
  @Put('placements/camp-examples')
  @RequirePermissions('article:read', 'article:publish')
  @ApiDataResponse(ExamplesViewDto)
  setExamples(@Body() input: ExamplesInputDto, @Req() req: HttpRequest) {
    return this.examples.update(input, auditActor(req));
  }
  @Post('revisions/preview')
  @HttpCode(200)
  @RequirePermissions('article:read')
  @RequireAnyPermissions('article:content', 'article:write')
  @ApiDataResponse(NewsPreviewResultDto)
  previewRevisions(@Body() input: NewsPreviewDto, @Req() req: HttpRequest) {
    return this.revisions.preview(input, webEditor(req.principal!));
  }
  @Post('revisions/:batchId/save')
  @HttpCode(200)
  @RequirePermissions('article:read')
  @RequireAnyPermissions('article:content', 'article:write')
  @ApiDataResponse(NewsReceiptDto, { array: true })
  saveRevisions(
    @Param('batchId') batchId: string,
    @Body() input: NewsSelectionDto,
    @Req() req: HttpRequest,
  ) {
    return this.revisions.save(batchId, input.ids, webEditor(req.principal!), auditActor(req));
  }
  @Get('revisions/receipts')
  @RequirePermissions('article:read')
  @RequireAnyPermissions('article:content', 'article:write')
  @ApiDataResponse(NewsReceiptDto, { array: true })
  revisionReceipts(@Req() req: HttpRequest) {
    return this.revisions.receipts(webEditor(req.principal!));
  }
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
    return this.articles.sort(input.items, auditActor(req), req.principal!);
  }
  @Get(':id')
  @RequirePermissions('article:read')
  @ApiDataResponse(AdminArticleDto)
  detail(@Param('id') id: string) {
    return this.articles.adminDetail(id);
  }
  @Post()
  @RequireAnyPermissions('article:write', 'article:content')
  @ApiDataResponse(AdminArticleDto, { status: 201 })
  create(@Body() input: ArticleInputDto, @Req() req: HttpRequest) {
    return this.articles.save(input, req.principal!, auditActor(req));
  }
  @Patch(':id')
  @RequireAnyPermissions('article:write', 'article:content')
  @ApiDataResponse(AdminArticleDto)
  update(@Param('id') id: string, @Body() input: ArticlePatchDto, @Req() req: HttpRequest) {
    return this.articles.save(input, req.principal!, auditActor(req), id);
  }
  @Get(':id/editorial-draft')
  @RequirePermissions('article:read')
  @ApiDataResponse(ArticleDraftViewDto)
  draft(@Param('id') id: string) {
    return this.articles.draft(id);
  }
  @Put(':id/editorial-draft')
  @RequireAnyPermissions('article:content', 'article:write')
  @ApiDataResponse(ArticleDraftViewDto)
  saveDraft(@Param('id') id: string, @Body() input: ArticleDraftSaveDto, @Req() req: HttpRequest) {
    return this.articles.saveDraft(id, input, req.principal!, auditActor(req));
  }
  @Post(':id/editorial-draft/discard')
  @HttpCode(200)
  @RequireAnyPermissions('article:content', 'article:write')
  @ApiDataResponse(ArticleDraftViewDto)
  discardDraft(
    @Param('id') id: string,
    @Body() input: ArticleDraftVersionDto,
    @Req() req: HttpRequest,
  ) {
    return this.articles.discardDraft(id, input, req.principal!, auditActor(req));
  }
  @Post(':id/editorial-draft/apply')
  @HttpCode(200)
  @RequirePermissions('article:publish')
  @ApiDataResponse(AdminArticleDto)
  applyDraft(
    @Param('id') id: string,
    @Body() input: ArticleDraftVersionDto,
    @Req() req: HttpRequest,
  ) {
    return this.articles.applyDraft(id, input, req.principal!, auditActor(req));
  }

  @Get(':id/editorial')
  @RequirePermissions('article:read')
  @ApiDataResponse(EditorialStateDto)
  editorial(@Param('id') id: string) {
    return this.articles.editorial(id);
  }
  @Post(':id/editorial/review')
  @HttpCode(200)
  @RequirePermissions('article:publish')
  @ApiDataResponse(EditorialStateDto)
  review(@Param('id') id: string, @Body() input: EditorialReviewDto, @Req() req: HttpRequest) {
    return this.articles.review(id, input, req.principal!, auditActor(req));
  }
  @Post(':id/editorial/publish')
  @HttpCode(200)
  @RequirePermissions('article:publish')
  @ApiDataResponse(AdminArticleDto)
  publishLocale(
    @Param('id') id: string,
    @Body() input: EditorialLocaleDto,
    @Req() req: HttpRequest,
  ) {
    return this.articles.publishLocale(id, input, req.principal!, auditActor(req));
  }
  @Get(':id/versions')
  @RequirePermissions('article:read')
  @ApiDataResponse(ArticleVersionDto, { array: true })
  versions(@Param('id') id: string) {
    return this.articles.versions(id);
  }
  @Post(':id/versions/:versionId/restore')
  @HttpCode(200)
  @RequireAnyPermissions('article:write', 'article:content')
  @ApiDataResponse(AdminArticleDto)
  restoreVersion(
    @Param('id') id: string,
    @Param('versionId') versionId: string,
    @Body() input: EditorialVersionDto,
    @Req() req: HttpRequest,
  ) {
    return this.articles.restoreVersion(id, versionId, input, req.principal!, auditActor(req));
  }
  @Post(':id/publish')
  @HttpCode(200)
  @RequirePermissions('article:publish')
  @ApiDataResponse(AdminArticleDto)
  publish(@Param('id') id: string, @Body() input: ArticlePublishDto, @Req() req: HttpRequest) {
    return this.articles.publish(
      id,
      input.scheduledAt,
      auditActor(req),
      req.principal!,
      input.expectedVersion,
    );
  }
  @Post(':id/offline')
  @HttpCode(200)
  @RequirePermissions('article:publish')
  @ApiDataResponse(AdminArticleDto)
  offline(@Param('id') id: string, @Body() input: ArticleOfflineDto, @Req() req: HttpRequest) {
    return this.articles.action(
      id,
      'offline',
      auditActor(req),
      req.principal!,
      input?.expectedVersion,
    );
  }
  @Delete(':id')
  @HttpCode(204)
  @RequirePermissions('article:write')
  @ApiEmptyResponse()
  async remove(@Param('id') id: string, @Req() req: HttpRequest) {
    await this.articles.action(id, 'delete', auditActor(req), req.principal!);
  }
  @Post(':id/restore')
  @HttpCode(200)
  @RequirePermissions('article:write')
  @ApiDataResponse(AdminArticleDto)
  restore(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.articles.action(id, 'restore', auditActor(req), req.principal!);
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
