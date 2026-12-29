import { ScopedMetrics } from '../../domain/ecosystem/scoped-metrics';
import {
  ScopedMetricsQueryDto,
  ScopedMetricReportDto,
} from '../../domain/ecosystem/operations.dto';
import { EcosystemMetrics } from '../../domain/ecosystem/metrics';
import {
  MetricsQueryDto,
  MetricComputeInputDto,
  MetricComputeResultDto,
} from '../../domain/ecosystem/operations.dto';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import {
  Controller,
  Body,
  Query,
  Get,
  Post,
  Put,
  Patch,
  HttpCode,
  Req,
  Param,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { ApiDataResponse } from '../../common/openapi';
import { EcosystemOperations, AUTOMATION_RULES } from '../../domain/ecosystem/operations';
import { OpsDigests } from '../../domain/ecosystem/ops-digests';
import { PlanListQueryDto } from '../../domain/ecosystem/shared.dto';
import {
  AutomationRuleDto,
  AutomationRuleInputDto,
  AutomationRulePatchDto,
  MetricReportDto,
  OpsAssigneeDto,
  OpsDigestDeliveryDto,
  OpsDigestPreferenceDto,
  OpsDigestSettingDto,
  OpsDigestSummaryDto,
  OpsListQueryDto,
  OpsReplyTemplateDto,
  OpsReplyTemplateInputDto,
  OpsReplyTemplatePatchDto,
  OpsRuleDefinitionDto,
  OpsTaskActionDto,
  OpsTaskBatchDto,
  OpsTaskDto,
  OpsTaskInputDto,
} from '../../domain/ecosystem/operations.dto';

@ApiTags('Plan · operations · admin')
@AdminAudience()
@TransactionalAudit()
@Controller('/api/admin/v1')
export class PlanOperationsAdminController {
  constructor(
    private readonly ops: EcosystemOperations,
    private readonly metrics: EcosystemMetrics,
    private readonly scopedMetrics: ScopedMetrics,
    private readonly digests: OpsDigests,
    private readonly idem: Idempotency,
  ) {}

  @Get('automation-rules')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getAutomationRules',
    summary: 'GET /api/admin/v1/automation-rules',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(AutomationRuleDto, { page: true })
  getAutomationRules(@Query() query: PlanListQueryDto) {
    return this.ops.rules(query);
  }

  @Post('automation-rules')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_postAutomationRules',
    summary: 'POST /api/admin/v1/automation-rules',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:write')
  @HttpCode(200)
  @ApiDataResponse(AutomationRuleDto)
  postAutomationRules(@Body() input: AutomationRuleInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.ops.saveRule(null, input, auditActor(req)));
  }

  @Get('metrics/cohorts')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getMetricsCohorts',
    summary: 'GET /api/admin/v1/metrics/cohorts',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(MetricReportDto)
  getMetricsCohorts(@Query() query: MetricsQueryDto) {
    return this.metrics.report('cohorts', query);
  }

  @Get('metrics/north-star')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getMetricsNorthStar',
    summary: 'GET /api/admin/v1/metrics/north-star',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(MetricReportDto)
  getMetricsNorthStar(@Query() query: MetricsQueryDto) {
    return this.metrics.report('north-star', query);
  }

  @Get('metrics/roles')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getMetricsRoles',
    summary: 'GET /api/admin/v1/metrics/roles',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(MetricReportDto)
  getMetricsRoles(@Query() query: MetricsQueryDto) {
    return this.metrics.report('roles', query);
  }

  @Get('ops/digest-settings')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsDigestSettings',
    summary: 'GET /api/admin/v1/ops/digest-settings',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsDigestSettingDto)
  getOpsDigestSettings() {
    return this.digests.settings();
  }

  @Put('ops/digest-settings')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_putOpsDigestSettings',
    summary: 'PUT /api/admin/v1/ops/digest-settings',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:write')
  @ApiDataResponse(OpsDigestSettingDto)
  putOpsDigestSettings(@Body() input: OpsDigestSettingDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.digests.saveSettings(input, auditActor(req)));
  }

  @Get('ops/tasks')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsTasks',
    summary: 'GET /api/admin/v1/ops/tasks',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsTaskDto, { page: true })
  getOpsTasks(@Query() query: OpsListQueryDto, @Req() req: HttpRequest) {
    return this.ops.list(query, req.principal!.permissions);
  }

  @Get('ops/tasks/:id')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsTasksId',
    summary: 'GET /api/admin/v1/ops/tasks/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpsTaskDto)
  getOpsTasksId(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.ops.detail(id, req.principal!.permissions);
  }

  @Post('ops/tasks/:id/transition')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_postOpsTasksIdTransition',
    summary: 'POST /api/admin/v1/ops/tasks/{id}/transition',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:write')
  @ApiParam({ name: 'id', type: String })
  @HttpCode(200)
  @ApiDataResponse(OpsTaskDto)
  postOpsTasksIdTransition(
    @Param('id') id: string,
    @Body() input: OpsTaskActionDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () => this.ops.transition(id, input, auditActor(req)));
  }

  @Get('automation-rules/catalog')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getAutomationCatalog',
    summary: 'GET /api/admin/v1/automation-rules/catalog',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsRuleDefinitionDto, { array: true })
  getAutomationCatalog() {
    return AUTOMATION_RULES;
  }

  @Get('automation-rules/:id')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getAutomationRulesId',
    summary: 'GET /api/admin/v1/automation-rules/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(AutomationRuleDto)
  getAutomationRulesId(@Param('id') id: string) {
    return this.ops.rule(id);
  }

  @Patch('automation-rules/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_patchAutomationRulesId',
    summary: 'PATCH /api/admin/v1/automation-rules/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(AutomationRuleDto)
  patchAutomationRulesId(
    @Param('id') id: string,
    @Body() input: AutomationRulePatchDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () => this.ops.saveRule(id, input, auditActor(req)));
  }

  @Get('ops/digest-preference')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsDigestPreference',
    summary: 'GET /api/admin/v1/ops/digest-preference',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsDigestPreferenceDto)
  getOpsDigestPreference(@Req() req: HttpRequest) {
    return this.digests.preference(req.principal!.id);
  }

  @Put('ops/digest-preference')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_putOpsDigestPreference',
    summary: 'PUT /api/admin/v1/ops/digest-preference',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsDigestPreferenceDto)
  putOpsDigestPreference(@Body() input: OpsDigestPreferenceDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.digests.savePreference(input, auditActor(req)));
  }

  @Get('ops/digests')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsDigests',
    summary: 'GET /api/admin/v1/ops/digests',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsDigestDeliveryDto, { page: true })
  getOpsDigests(@Query() query: PlanListQueryDto) {
    return this.digests.deliveries(query);
  }

  @Get('ops/summary')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsSummary',
    summary: 'GET /api/admin/v1/ops/summary',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsDigestSummaryDto)
  getOpsSummary() {
    return this.digests.summary();
  }

  @Get('ops/assignees')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsAssignees',
    summary: 'GET /api/admin/v1/ops/assignees',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsAssigneeDto, { array: true })
  getOpsAssignees() {
    return this.ops.assignees();
  }

  @Post('ops/tasks')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_postOpsTasks',
    summary: 'POST /api/admin/v1/ops/tasks',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:write')
  @HttpCode(200)
  @ApiDataResponse(OpsTaskDto)
  postOpsTasks(@Body() input: OpsTaskInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.ops.createManual(input, auditActor(req)));
  }

  @Post('ops/tasks/batch')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_postOpsTasksBatch',
    summary: 'POST /api/admin/v1/ops/tasks/batch',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:write')
  @HttpCode(200)
  @ApiDataResponse(OpsTaskDto, { array: true })
  postOpsTasksBatch(@Body() input: OpsTaskBatchDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.ops.batch(input, auditActor(req)));
  }

  @Get('ops/reply-templates')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsReplyTemplates',
    summary: 'GET /api/admin/v1/ops/reply-templates',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsReplyTemplateDto, { page: true })
  getOpsReplyTemplates(@Query() query: OpsListQueryDto) {
    return this.ops.templates(query);
  }

  @Post('ops/reply-templates')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_postOpsReplyTemplates',
    summary: 'POST /api/admin/v1/ops/reply-templates',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:write')
  @HttpCode(200)
  @ApiDataResponse(OpsReplyTemplateDto)
  postOpsReplyTemplates(@Body() input: OpsReplyTemplateInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.ops.saveTemplate(null, input, auditActor(req)));
  }

  @Patch('ops/reply-templates/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_patchOpsReplyTemplatesId',
    summary: 'PATCH /api/admin/v1/ops/reply-templates/{id}',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpsReplyTemplateDto)
  patchOpsReplyTemplatesId(
    @Param('id') id: string,
    @Body() input: OpsReplyTemplatePatchDto,
    @Req() req: HttpRequest,
  ) {
    return planWrite(this.idem, req, () => this.ops.saveTemplate(id, input, auditActor(req)));
  }
  @Post('metrics/recompute')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_postMetricsRecompute',
    summary: 'Recompute one completed Beijing business day',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:write')
  @HttpCode(200)
  @ApiDataResponse(MetricComputeResultDto)
  postMetricsRecompute(@Body() input: MetricComputeInputDto, @Req() req: HttpRequest) {
    return planWrite(this.idem, req, () => this.metrics.compute(input.date, auditActor(req)));
  }
  @Get('metrics/retention')
  @ApiOperation({ operationId: 'PlanOperationsAdminController_metricsRetention' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(MetricReportDto)
  metricsRetention(@Query() q: MetricsQueryDto) {
    return this.metrics.report('retention', q);
  }

  @Get('metrics/governance')
  @ApiOperation({ operationId: 'PlanOperationsAdminController_metricsGovernance' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(MetricReportDto)
  metricsGovernance(@Query() q: MetricsQueryDto) {
    return this.metrics.report('governance', q);
  }

  @Get('metrics/operations')
  @ApiOperation({ operationId: 'PlanOperationsAdminController_metricsOperations' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(MetricReportDto)
  metricsOperations(@Query() q: MetricsQueryDto) {
    return this.metrics.report('operations', q);
  }

  @Get('metrics/scopes/:scopeType/:id')
  @ApiOperation({ operationId: 'PlanOperationsAdminController_scopeMetrics' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_operations:read')
  @ApiParam({ name: 'scopeType', enum: ['TEAM', 'SCHOOL', 'ORG'] })
  @ApiDataResponse(ScopedMetricReportDto)
  scopeMetrics(
    @Req() req: HttpRequest,
    @Param('scopeType') type: string,
    @Param('id') id: string,
    @Query() q: ScopedMetricsQueryDto,
  ) {
    return this.scopedMetrics.report(req.principal!, type, id, q);
  }
}
