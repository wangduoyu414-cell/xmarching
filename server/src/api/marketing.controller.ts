import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags, ApiResponse } from '@nestjs/swagger';
import { Response } from 'express';
import { AdminAudience, Public, RequirePermissions } from '../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../common/openapi';
import { auditActor, TransactionalAudit } from '../common/audit';
import { PaginationDto } from '../common/pagination';
import { HttpRequest } from '../common/http';
import { Env } from '../config/env';
import { Editorial } from '../domain/marketing/editorial';
import { Sources, SOURCE_COOKIE, SOURCE_WINDOW } from '../domain/marketing/sources';
import { SourceReports } from '../domain/marketing/report';
import {
  RelationInput,
  RelationPatch,
  RelationQuery,
  RelationView,
  PublicLink,
  SignalInput,
  SourceInput,
  SourcePatch,
  SourceView,
  SourceReportQuery,
  SourceReportRow,
} from '../domain/marketing/dto';
import { Settings } from '../domain/site/settings';
import { SiteQuery } from './public/site.controller';
@ApiTags('Editorial links and marketing sources')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1')
export class MarketingAdminController {
  constructor(
    private readonly editorial: Editorial,
    private readonly sources: Sources,
    private readonly reports: SourceReports,
    private readonly settings: Settings,
  ) {}
  @Get('editorial-relations')
  @RequirePermissions('article:read')
  @ApiDataResponse(RelationView, { page: true })
  async relations(@Query() q: RelationQuery, @Req() req: HttpRequest) {
    return this.editorial.list(q, req.principal!.id, await this.settings.language(req));
  }
  @Post('editorial-relations')
  @RequirePermissions('article:write')
  @ApiDataResponse(RelationView, { status: 201 })
  async create(@Body() input: RelationInput, @Req() req: HttpRequest) {
    return this.editorial.save(input, auditActor(req), await this.settings.language(req));
  }
  @Patch('editorial-relations/:id')
  @RequirePermissions('article:write')
  @ApiDataResponse(RelationView)
  async edit(@Param('id') id: string, @Body() input: RelationPatch, @Req() req: HttpRequest) {
    return this.editorial.save(input, auditActor(req), await this.settings.language(req), id);
  }
  @Get('marketing-sources')
  @RequirePermissions('article:read')
  @ApiDataResponse(SourceView, { page: true })
  async sourceList(@Query() q: PaginationDto, @Req() req: HttpRequest) {
    return this.sources.list(q, req.principal!.id, await this.settings.language(req));
  }
  @Post('marketing-sources')
  @RequirePermissions('article:write')
  @ApiDataResponse(SourceView, { status: 201 })
  async sourceCreate(@Body() input: SourceInput, @Req() req: HttpRequest) {
    return this.sources.save(input, auditActor(req), await this.settings.language(req));
  }
  @Patch('marketing-sources/:code')
  @RequirePermissions('article:write')
  @ApiDataResponse(SourceView)
  async sourceEdit(
    @Param('code') code: string,
    @Body() input: SourcePatch,
    @Req() req: HttpRequest,
  ) {
    return this.sources.save(input, auditActor(req), await this.settings.language(req), code);
  }
  @Get('stats/sources')
  @RequirePermissions('revenue:read')
  @ApiDataResponse(SourceReportRow, { array: true })
  report(@Query() q: SourceReportQuery) {
    return this.reports.report(q);
  }
}
@ApiTags('Editorial links')
@Controller('api/v1')
export class MarketingPublicController {
  constructor(
    private readonly editorial: Editorial,
    private readonly sources: Sources,
    private readonly settings: Settings,
    private readonly env: Env,
  ) {}
  @Public()
  @Get('editorial-links/:type/:id')
  @Header('Cache-Control', 'private, no-store')
  @ApiDataResponse(PublicLink, { array: true })
  async related(
    @Param('type') type: string,
    @Param('id') id: string,
    @Query() _q: SiteQuery,
    @Req() req: HttpRequest,
  ) {
    return this.editorial.publicLinks(type, id, await this.settings.language(req));
  }
  @Public()
  @Get('go/:code')
  @HttpCode(302)
  @ApiResponse({
    status: 302,
    description: 'Opens the published destination and sets a first-party attribution cookie.',
  })
  async open(
    @Param('code') code: string,
    @Query() _q: SiteQuery,
    @Req() req: HttpRequest,
    @Res() res: Response,
  ) {
    const lang = await this.settings.language(req);
    const { path, token } = await this.sources.open(code, lang, req);
    res.set('Cache-Control', 'private, no-store');
    if (token)
      res.cookie(SOURCE_COOKIE, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: this.env.get('NODE_ENV') === 'production',
        maxAge: SOURCE_WINDOW,
        path: '/',
      });
    res.redirect(302, new URL('/' + lang.toLowerCase() + path, this.env.get('WEB_ORIGIN')).href);
  }
  @Public()
  @Post('marketing-sources/:code/signals')
  @HttpCode(204)
  @ApiEmptyResponse()
  async signal(@Param('code') code: string, @Body() input: SignalInput, @Req() req: HttpRequest) {
    await this.sources.signal(code, input, req);
  }
}
