import { Body, Controller, Get, Header, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { AdminAudience, RequireAnyPermissions } from '../../common/security';
import {
  AssistanceBatchDto,
  AssistanceCatalogDto,
  AssistancePageDto,
  AssistanceQueryDto,
  AssistanceReceiptDto,
  AssistanceSaveDto,
  AssistanceSelectionDto,
} from '../../domain/assistance/dto';
import { Assistance } from '../../domain/assistance/service';
import { rules } from '../../domain/assistance/catalog';

const grants = Array.from(new Set(Object.values(rules).map(([read]) => read)));
@ApiTags('Staff assistance')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/assistance')
export class AssistanceController {
  constructor(private readonly assistance: Assistance) {}
  @Get()
  @RequireAnyPermissions(...grants)
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(AssistanceCatalogDto)
  catalog(@Req() req: HttpRequest) {
    return this.assistance.catalog(req.principal!);
  }
  @Get(':scene')
  @RequireAnyPermissions(...grants)
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(AssistancePageDto)
  list(@Param('scene') scene: string, @Query() query: AssistanceQueryDto, @Req() req: HttpRequest) {
    return this.assistance.list(req.principal!, scene, query.page ?? 1);
  }
  @Post(':scene/prepare')
  @HttpCode(200)
  @RequireAnyPermissions(...grants)
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(AssistanceBatchDto)
  prepare(
    @Param('scene') scene: string,
    @Body() input: AssistanceSelectionDto,
    @Req() req: HttpRequest,
  ) {
    return this.assistance.prepare(req.principal!, scene, input, auditActor(req));
  }
  @Post(':scene/create')
  @HttpCode(200)
  @RequireAnyPermissions('article:write', 'article:content', 'course:write', 'event:write')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(AssistanceReceiptDto)
  create(@Param('scene') scene: string, @Body() input: AssistanceSaveDto, @Req() req: HttpRequest) {
    return this.assistance.create(req.principal!, scene, input, auditActor(req));
  }
  @Post(':scene/save')
  @HttpCode(200)
  @RequireAnyPermissions(...grants)
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(AssistanceReceiptDto)
  save(@Param('scene') scene: string, @Body() input: AssistanceSaveDto, @Req() req: HttpRequest) {
    return this.assistance.save(req.principal!, scene, input, auditActor(req));
  }
}
