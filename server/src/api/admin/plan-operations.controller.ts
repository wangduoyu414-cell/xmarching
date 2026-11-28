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
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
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
    summary: 'DRAFT · GET /api/admin/v1/metrics/cohorts',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(MetricReportDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMetricsCohorts(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_getMetricsCohorts',
    });
  }
  @Get('metrics/north-star')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getMetricsNorthStar',
    summary: 'DRAFT · GET /api/admin/v1/metrics/north-star',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(MetricReportDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMetricsNorthStar(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_getMetricsNorthStar',
    });
  }
  @Get('metrics/roles')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getMetricsRoles',
    summary: 'DRAFT · GET /api/admin/v1/metrics/roles',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(MetricReportDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMetricsRoles(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_getMetricsRoles',
    });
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
  getOpsTasks(@Query() query: OpsListQueryDto) {
    return this.ops.list(query);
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
  getOpsTasksId(@Param('id') id: string) {
    return this.ops.detail(id);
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
}
