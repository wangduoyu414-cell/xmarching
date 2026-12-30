import { Body, Controller, Get, HttpCode, Param, Post, Put, Req, Res } from '@nestjs/common';
import { ApiPayloadTooLargeResponse, ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { auditActor, Audit, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { Results } from '../../domain/results/results';
import {
  AdminResultDto,
  ResultRevisionDto,
  ResultWorkspaceDto,
  ReplaceResultsDto,
  ImportResultsDto,
  ImportResultsResultDto,
} from '../../domain/results/result.dto';
@ApiTags('Event results')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/events')
export class AdminResultsController {
  constructor(
    private readonly results: Results,
    private readonly audit: Audit,
  ) {}
  @Get('results/template')
  @RequirePermissions('result:write')
  @ApiXlsxResponse()
  async template(@Req() req: HttpRequest, @Res() res: Response) {
    const buffer = await this.results.template();
    await this.audit.write({
      ...auditActor(req),
      action: 'event_results.template',
      resourceType: 'event_results',
    });
    sendWorkbook(res, 'result-template', buffer);
  }
  @Get(':id/results')
  @RequirePermissions('event:read')
  @ApiDataResponse(AdminResultDto, { array: true })
  list(@Param('id') id: string) {
    return this.results.list(id);
  }
  @Get(':id/results/workspace')
  @RequirePermissions('event:read')
  @ApiDataResponse(ResultWorkspaceDto)
  workspace(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.results.workspace(
      id,
      req.principal!.permissions.includes('result:write'),
      req.acceptsLanguages('zh-CN', 'en') || 'zh-CN',
      req.principal!.id,
    );
  }
  @Post(':id/results/discard')
  @HttpCode(200)
  @RequirePermissions('result:write')
  @ApiDataResponse(ResultWorkspaceDto)
  discard(@Param('id') id: string, @Body() input: ResultRevisionDto, @Req() req: HttpRequest) {
    return this.results.discard(id, input.expectedRevision, auditActor(req));
  }
  @Put(':id/results')
  @ApiPayloadTooLargeResponse({ type: ErrorResponseDto })
  @RequirePermissions('result:write')
  @ApiDataResponse(AdminResultDto, { array: true })
  replace(@Param('id') id: string, @Body() input: ReplaceResultsDto, @Req() req: HttpRequest) {
    return this.results.replace(id, input, auditActor(req));
  }
  @Post(':id/results/import')
  @ApiPayloadTooLargeResponse({ type: ErrorResponseDto })
  @HttpCode(200)
  @RequirePermissions('result:write')
  @ApiDataResponse(ImportResultsResultDto)
  import(@Param('id') id: string, @Body() input: ImportResultsDto, @Req() req: HttpRequest) {
    return this.results.import(
      id,
      input.fileId,
      req.principal!,
      auditActor(req),
      input.expectedRevision,
    );
  }
}
