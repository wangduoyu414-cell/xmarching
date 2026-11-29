import {
  Controller,
  Get,
  Post,
  Patch,
  Req,
  Query,
  Param,
  Body,
  HttpCode,
  Header,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Elections } from '../../domain/ecosystem/elections';

import {
  ElectionQueryDto,
  ElectionDto,
  ElectionInputDto,
  ElectionPatchDto,
  ElectionStatusDto,
  ElectionNominationDto,
  ElectionNominationDecisionDto,
  ElectionReviewDto,
} from '../../domain/ecosystem/elections.dto';
@ApiTags('Annual elections')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanElectionsAdminController {
  constructor(
    private readonly service: Elections,
    private readonly idem: Idempotency,
  ) {}
  @Get('elections')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiOperation({ operationId: 'PlanElectionsAdminController_list' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionDto, { page: true })
  list(@Req() req: HttpRequest, @Query() q: ElectionQueryDto) {
    return this.service.list(req.principal!, q);
  }
  @Get('elections/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiOperation({ operationId: 'PlanElectionsAdminController_detail' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionDto)
  detail(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.service.list(req.principal!, new ElectionQueryDto(), id);
  }
  @Post('elections')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanElectionsAdminController_create' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionDto)
  create(@Req() req: HttpRequest, @Body() input: ElectionInputDto) {
    return planWrite(this.idem, req, () =>
      this.service.save(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('elections/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanElectionsAdminController_edit' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionDto)
  edit(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ElectionPatchDto) {
    return planWrite(this.idem, req, () =>
      this.service.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('elections/:id/status')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanElectionsAdminController_status' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionDto)
  status(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ElectionStatusDto) {
    return planWrite(this.idem, req, () =>
      this.service.status(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('election-nominations')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiOperation({ operationId: 'PlanElectionsAdminController_nominations' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionNominationDto, { page: true })
  nominations(@Req() req: HttpRequest, @Query() q: ElectionQueryDto) {
    return this.service.nominations(req.principal!, q, q.targetId);
  }
  @Post('election-nominations/:id/decide')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanElectionsAdminController_decide' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionNominationDto)
  decide(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ElectionNominationDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.service.decide(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('election-nominations/:id/reviews')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiOperation({ operationId: 'PlanElectionsAdminController_reviews' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionReviewDto, { array: true })
  reviews(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.service.reviews(req.principal!, id);
  }
}
