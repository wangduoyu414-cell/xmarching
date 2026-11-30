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
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { PaginationDto } from '../../common/pagination';
import { HttpRequest } from '../../common/http';
import { Sponsors } from '../../domain/ecosystem/sponsors';
import {
  SponsorInputDto,
  SponsorPatchDto,
  SponsorRecordDto,
} from '../../domain/ecosystem/sponsors.dto';
@ApiTags('Content sponsors')
@AdminAudience()
@Controller('/api/admin/v1/sponsorships')
export class SponsorsAdminController {
  constructor(
    private readonly sponsors: Sponsors,
    private readonly idem: Idempotency,
  ) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_operations:read')
  @ApiOperation({ operationId: 'SponsorsAdminController_list' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SponsorRecordDto, { page: true })
  list(@Req() req: HttpRequest, @Query() q: PaginationDto) {
    return this.sponsors.list(req.principal!, q);
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_operations:read')
  @ApiOperation({ operationId: 'SponsorsAdminController_detail' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SponsorRecordDto)
  detail(@Req() req: HttpRequest, @Param('id') id: string, @Query() q: PaginationDto) {
    return this.sponsors.list(req.principal!, q, id);
  }
  @Post()
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @RequirePermissions('ecosystem_operations:write')
  @ApiOperation({ operationId: 'SponsorsAdminController_create' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SponsorRecordDto)
  create(@Req() req: HttpRequest, @Body() input: SponsorInputDto) {
    return planWrite(this.idem, req, () =>
      this.sponsors.save(req.principal!, input, auditActor(req)),
    );
  }
  @Patch(':id')
  @PlanMutation()
  @TransactionalAudit()
  @RequirePermissions('ecosystem_operations:write')
  @ApiOperation({ operationId: 'SponsorsAdminController_patch' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SponsorRecordDto)
  patch(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: SponsorPatchDto) {
    return planWrite(this.idem, req, () =>
      this.sponsors.save(req.principal!, input, auditActor(req), id),
    );
  }
}
