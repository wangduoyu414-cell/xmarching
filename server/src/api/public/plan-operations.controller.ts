import { ScopedMetrics } from '../../domain/ecosystem/scoped-metrics';
import {
  ScopedMetricsQueryDto,
  ScopedMetricReportDto,
} from '../../domain/ecosystem/operations.dto';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Controller, Body, Post, HttpCode, Req, Get, Param, Query, Header } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { EcosystemActivity } from '../../domain/ecosystem/activity';
import { ActivityEventInputDto, ActivityReceiptDto } from '../../domain/ecosystem/operations.dto';

@ApiTags('Plan · operations · public')
@Controller('/api/v1')
export class PlanOperationsPublicController {
  constructor(
    private readonly activity: EcosystemActivity,
    private readonly metrics: ScopedMetrics,
    private readonly idem: Idempotency,
  ) {}
  @Post('activity-events')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsPublicController_postActivityEvents',
    summary: 'POST /api/v1/activity-events',
    description:
      'Authenticated browsing events only; lesson starts require an authorized active playback. Business facts cannot be supplied by clients.',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiDataResponse(ActivityReceiptDto)
  postActivityEvents(@Body() input: ActivityEventInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () =>
      this.activity.accept(req.principal!, input, req.get('Idempotency-Key')!),
    );
  }
  @Get('teams/:id/metrics')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanOperationsPublicController_teamsMetrics' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ScopedMetricReportDto)
  teamsMetrics(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() q: ScopedMetricsQueryDto,
  ) {
    return this.metrics.report(req.principal!, 'TEAM', id, q);
  }

  @Get('schools/:id/metrics')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanOperationsPublicController_schoolsMetrics' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ScopedMetricReportDto)
  schoolsMetrics(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() q: ScopedMetricsQueryDto,
  ) {
    return this.metrics.report(req.principal!, 'SCHOOL', id, q);
  }

  @Get('orgs/:id/metrics')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanOperationsPublicController_orgsMetrics' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ScopedMetricReportDto)
  orgsMetrics(@Req() req: HttpRequest, @Param('id') id: string, @Query() q: ScopedMetricsQueryDto) {
    return this.metrics.report(req.principal!, 'ORG', id, q);
  }
}
