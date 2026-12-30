import { Controller, Get, Post, Req, Body, Param, HttpCode, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions, RequireAnyPermissions } from '../../common/security';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import {
  NewsConsentDto,
  NewsCodeDto,
  NewsAccessListDto,
  NewsGrants,
} from '../../domain/content/news-grants';
@ApiTags('News assistant')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/news-agent/grants')
export class NewsGrantsController {
  constructor(private readonly grants: NewsGrants) {}
  @Get()
  @RequirePermissions('article:read')
  @ApiDataResponse(NewsAccessListDto)
  list(@Req() req: HttpRequest) {
    return this.grants.list(req.principal!.id);
  }
  @Post()
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('article:read')
  @RequireAnyPermissions('article:content', 'article:write')
  @ApiDataResponse(NewsCodeDto)
  approve(@Body() input: NewsConsentDto, @Req() req: HttpRequest) {
    return this.grants.approve(req.principal!, input, auditActor(req));
  }
  @Post(':id/revoke')
  @HttpCode(204)
  @RequirePermissions('article:read')
  @ApiEmptyResponse()
  revoke(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.grants.revoke(id, auditActor(req));
  }
}
