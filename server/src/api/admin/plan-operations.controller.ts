import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Put, Patch, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  OpsTaskDto,
  OpsTaskActionDto,
  AutomationRuleInputDto,
  AutomationRulePatchDto,
  AutomationRuleDto,
  OpsDigestSettingDto,
  MetricReportDto,
} from '../../domain/ecosystem/operations.dto';
import { PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · operations · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanOperationsAdminController {
  @Get('automation-rules')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getAutomationRules',
    summary: 'DRAFT · GET /api/admin/v1/automation-rules',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(AutomationRuleDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getAutomationRules(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_getAutomationRules',
    });
  }

  @Post('automation-rules')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_postAutomationRules',
    summary: 'DRAFT · POST /api/admin/v1/automation-rules',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:write')
  @HttpCode(200)
  @ApiDataResponse(AutomationRuleDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postAutomationRules(@Body() _input: AutomationRuleInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_postAutomationRules',
    });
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
    summary: 'DRAFT · GET /api/admin/v1/ops/digest-settings',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsDigestSettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOpsDigestSettings() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_getOpsDigestSettings',
    });
  }

  @Put('ops/digest-settings')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_putOpsDigestSettings',
    summary: 'DRAFT · PUT /api/admin/v1/ops/digest-settings',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:write')
  @ApiDataResponse(OpsDigestSettingDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  putOpsDigestSettings(@Body() _input: OpsDigestSettingDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_putOpsDigestSettings',
    });
  }

  @Get('ops/tasks')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsTasks',
    summary: 'DRAFT · GET /api/admin/v1/ops/tasks',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:read')
  @ApiDataResponse(OpsTaskDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOpsTasks(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_getOpsTasks',
    });
  }

  @Get('ops/tasks/:id')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getOpsTasksId',
    summary: 'DRAFT · GET /api/admin/v1/ops/tasks/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpsTaskDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOpsTasksId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_getOpsTasksId',
    });
  }

  @Post('ops/tasks/:id/transition')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_postOpsTasksIdTransition',
    summary: 'DRAFT · POST /api/admin/v1/ops/tasks/{id}/transition',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpsTaskDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOpsTasksIdTransition(@Body() _input: OpsTaskActionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_postOpsTasksIdTransition',
    });
  }

  @Get('automation-rules/:id')
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_getAutomationRulesId',
    summary: 'DRAFT · GET /api/admin/v1/automation-rules/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(AutomationRuleDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getAutomationRulesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_getAutomationRulesId',
    });
  }

  @Patch('automation-rules/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanOperationsAdminController_patchAutomationRulesId',
    summary: 'DRAFT · PATCH /api/admin/v1/automation-rules/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_operations:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(AutomationRuleDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchAutomationRulesId(@Body() _input: AutomationRulePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'operations',
      operationId: 'PlanOperationsAdminController_patchAutomationRulesId',
    });
  }
}
