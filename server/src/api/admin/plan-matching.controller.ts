import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  RfqTemplateInputDto,
  RfqTemplatePatchDto,
  RfqTemplateDto,
  MatchingRequestDto,
  MatchingDealDto,
  DealDecisionInputDto,
  MatchingSettlementDto,
  OpportunityDto,
  ChecklistTemplateInputDto,
  ChecklistTemplatePatchDto,
  ChecklistTemplateDto,
} from '../../domain/ecosystem/matching.dto';
import {
  PlanReasonDto,
  PlanDecisionDto,
  PlanListQueryDto,
} from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · matching · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanMatchingAdminController {
  @Get('checklist-templates')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getChecklistTemplates',
    summary: 'DRAFT · GET /api/admin/v1/checklist-templates',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiDataResponse(ChecklistTemplateDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getChecklistTemplates(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getChecklistTemplates',
    });
  }

  @Post('checklist-templates')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postChecklistTemplates',
    summary: 'DRAFT · POST /api/admin/v1/checklist-templates',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:write')
  @HttpCode(200)
  @ApiDataResponse(ChecklistTemplateDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postChecklistTemplates(@Body() _input: ChecklistTemplateInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_postChecklistTemplates',
    });
  }

  @Get('deals')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getDeals',
    summary: 'DRAFT · GET /api/admin/v1/deals',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiDataResponse(MatchingDealDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getDeals(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getDeals',
    });
  }

  @Get('opportunities')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getOpportunities',
    summary: 'DRAFT · GET /api/admin/v1/opportunities',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiDataResponse(OpportunityDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOpportunities(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getOpportunities',
    });
  }

  @Get('requests')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRequests',
    summary: 'DRAFT · GET /api/admin/v1/requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiDataResponse(MatchingRequestDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRequests(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getRequests',
    });
  }

  @Get('rfq-templates')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRfqTemplates',
    summary: 'DRAFT · GET /api/admin/v1/rfq-templates',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiDataResponse(RfqTemplateDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRfqTemplates(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getRfqTemplates',
    });
  }

  @Post('rfq-templates')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postRfqTemplates',
    summary: 'DRAFT · POST /api/admin/v1/rfq-templates',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:write')
  @HttpCode(200)
  @ApiDataResponse(RfqTemplateDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postRfqTemplates(@Body() _input: RfqTemplateInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_postRfqTemplates',
    });
  }

  @Get('settlements')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getSettlements',
    summary: 'DRAFT · GET /api/admin/v1/settlements',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiDataResponse(MatchingSettlementDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSettlements(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getSettlements',
    });
  }

  @Get('checklist-templates/:id')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getChecklistTemplatesId',
    summary: 'DRAFT · GET /api/admin/v1/checklist-templates/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ChecklistTemplateDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getChecklistTemplatesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getChecklistTemplatesId',
    });
  }

  @Patch('checklist-templates/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_patchChecklistTemplatesId',
    summary: 'DRAFT · PATCH /api/admin/v1/checklist-templates/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ChecklistTemplateDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchChecklistTemplatesId(@Body() _input: ChecklistTemplatePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_patchChecklistTemplatesId',
    });
  }

  @Get('deals/:id')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getDealsId',
    summary: 'DRAFT · GET /api/admin/v1/deals/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingDealDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getDealsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getDealsId',
    });
  }

  @Get('opportunities/:id')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getOpportunitiesId',
    summary: 'DRAFT · GET /api/admin/v1/opportunities/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOpportunitiesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getOpportunitiesId',
    });
  }

  @Get('requests/:id')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRequestsId',
    summary: 'DRAFT · GET /api/admin/v1/requests/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRequestsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getRequestsId',
    });
  }

  @Get('rfq-templates/:id')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getRfqTemplatesId',
    summary: 'DRAFT · GET /api/admin/v1/rfq-templates/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(RfqTemplateDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRfqTemplatesId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getRfqTemplatesId',
    });
  }

  @Patch('rfq-templates/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_patchRfqTemplatesId',
    summary: 'DRAFT · PATCH /api/admin/v1/rfq-templates/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(RfqTemplateDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchRfqTemplatesId(@Body() _input: RfqTemplatePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_patchRfqTemplatesId',
    });
  }

  @Get('settlements/:id')
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_getSettlementsId',
    summary: 'DRAFT · GET /api/admin/v1/settlements/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingSettlementDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getSettlementsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_getSettlementsId',
    });
  }

  @Post('deals/:id/resolve-dispute')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postDealsIdResolveDispute',
    summary: 'DRAFT · POST /api/admin/v1/deals/{id}/resolve-dispute',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingDealDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postDealsIdResolveDispute(@Body() _input: DealDecisionInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_postDealsIdResolveDispute',
    });
  }

  @Post('opportunities/:id/review')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postOpportunitiesIdReview',
    summary: 'DRAFT · POST /api/admin/v1/opportunities/{id}/review',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOpportunitiesIdReview(@Body() _input: PlanDecisionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_postOpportunitiesIdReview',
    });
  }

  @Post('settlements/:id/retry')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingAdminController_postSettlementsIdRetry',
    summary: 'DRAFT · POST /api/admin/v1/settlements/{id}/retry',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_matching:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingSettlementDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postSettlementsIdRetry(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingAdminController_postSettlementsIdRetry',
    });
  }
}
