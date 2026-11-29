import { Controller, Get, Post, Req, Query, Param, Body, HttpCode, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Elections } from '../../domain/ecosystem/elections';

import {
  ElectionQueryDto,
  ElectionDto,
  ElectionNominationDto,
  ElectionNominateDto,
  ElectionReviewInputDto,
  ElectionReviewDto,
  ElectionResultDto,
} from '../../domain/ecosystem/elections.dto';
@ApiTags('Annual elections')
@Controller('/api/v1')
export class PlanElectionsPublicController {
  constructor(
    private readonly service: Elections,
    private readonly idem: Idempotency,
  ) {}
  @Get('elections')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanElectionsPublicController_list' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionDto, { page: true })
  list(@Query() q: ElectionQueryDto) {
    return this.service.list(undefined, q);
  }
  @Get('elections/:id')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanElectionsPublicController_detail' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionDto)
  detail(@Param('id') id: string) {
    return this.service.list(undefined, new ElectionQueryDto(), id);
  }
  @Get('elections/:id/results')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanElectionsPublicController_results' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionResultDto, { array: true })
  results(@Param('id') id: string, @Query() q: ElectionQueryDto) {
    return this.service.results(id, q.lang);
  }
  @Get('elections/:id/nominations')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanElectionsPublicController_nominations' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionNominationDto, { page: true })
  nominations(@Req() req: HttpRequest, @Param('id') id: string, @Query() q: ElectionQueryDto) {
    return this.service.nominations(req.principal!, q, id);
  }
  @Post('elections/:id/nominations')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanElectionsPublicController_nominate' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionNominationDto)
  nominate(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ElectionNominateDto) {
    return planWrite(this.idem, req, () =>
      this.service.nominate(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('election-nominations/:id/reviews')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanElectionsPublicController_review' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ElectionReviewDto)
  review(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ElectionReviewInputDto) {
    return planWrite(this.idem, req, () =>
      this.service.review(req.principal!, id, input, auditActor(req)),
    );
  }
}
