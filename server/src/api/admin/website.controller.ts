import { Body, Controller, Get, Param, Put, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequireAnyPermissions } from '../../common/security';
import { TransactionalAudit, auditActor } from '../../common/audit';
import { ApiDataResponse } from '../../common/openapi';
import type { HttpRequest } from '../../common/http';
import { WebsiteContent } from '../../domain/site/website';
import {
  WebsiteFieldDto,
  WebsiteEventDto,
  WebsiteFileReferenceDto,
  WebsiteRevisionDto,
  WebsiteWriteDto,
} from '../../domain/site/website.dto';
@ApiTags('Website content')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/website-content')
export class AdminWebsiteController {
  constructor(private readonly website: WebsiteContent) {}
  @Get(':locale')
  @RequireAnyPermissions('setting:write', 'setting:content', 'website:publish')
  @ApiDataResponse(WebsiteFieldDto, { array: true })
  list(@Param('locale') locale: string, @Req() req: HttpRequest) {
    return this.website.list(locale, req.principal!);
  }
  @Get(':locale/partner-events')
  @RequireAnyPermissions('setting:write', 'setting:content', 'website:publish')
  @ApiDataResponse(WebsiteEventDto, { array: true })
  partnerEvents(@Param('locale') locale: string) {
    return this.website.partnerEvents(locale);
  }
  @Get('files/:fileId/references')
  @RequireAnyPermissions('setting:write', 'setting:content', 'website:publish')
  @ApiDataResponse(WebsiteFileReferenceDto, { array: true })
  references(@Param('fileId') fileId: string, @Req() req: HttpRequest) {
    return this.website.references(fileId, req.principal!);
  }
  @Get(':locale/:slot/history')
  @RequireAnyPermissions('setting:write', 'setting:content', 'website:publish')
  @ApiDataResponse(WebsiteRevisionDto, { array: true })
  history(@Param('locale') locale: string, @Param('slot') slot: string, @Req() req: HttpRequest) {
    return this.website.history(locale, slot, req.principal!);
  }
  @Put(':locale/:slot')
  @RequireAnyPermissions('setting:write', 'setting:content', 'website:publish')
  @ApiDataResponse(WebsiteFieldDto)
  write(
    @Param('locale') locale: string,
    @Param('slot') slot: string,
    @Body() body: WebsiteWriteDto,
    @Req() req: HttpRequest,
  ) {
    return this.website.write(locale, slot, body, req.principal!, auditActor(req));
  }
}
