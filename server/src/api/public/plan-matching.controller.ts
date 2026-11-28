import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, Patch, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  RfqTemplateDto,
  MatchingRequestInputDto,
  MatchingRequestPatchDto,
  MatchingRequestDto,
  MatchingQuoteInputDto,
  MatchingQuotePatchDto,
  MatchingQuoteDto,
  AwardQuoteInputDto,
  MatchingDealDto,
  DealDeliveryInputDto,
  ComparisonQueryDto,
  DealReviewInputDto,
  DealReviewDto,
  ReviewReplyInputDto,
  OpportunityInputDto,
  OpportunityPatchDto,
  OpportunityDto,
  OpportunityApplicationInputDto,
  OpportunityApplicationDto,
  ApplicationPatchDto,
  SeasonChecklistInputDto,
  ChecklistItemPatchDto,
  ChecklistItemDto,
  SeasonChecklistDto,
} from '../../domain/ecosystem/matching.dto';
import {
  PlanReasonDto,
  PlanListQueryDto,
  PlanExportDto,
  PlanPayInputDto,
  PlanPaymentDto,
} from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · matching · public')
@Controller('/api/v1')
export class PlanMatchingPublicController {
  @Get('opportunities')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOpportunities',
    summary: 'DRAFT · GET /api/v1/opportunities',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiDataResponse(OpportunityDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOpportunities(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_getOpportunities',
    });
  }

  @Post('opportunities')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postOpportunities',
    summary: 'DRAFT · POST /api/v1/opportunities',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(OpportunityDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOpportunities(@Body() _input: OpportunityInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postOpportunities',
    });
  }

  @Post('requests')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequests',
    summary: 'DRAFT · POST /api/v1/requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(MatchingRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postRequests(@Body() _input: MatchingRequestInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postRequests',
    });
  }

  @Get('rfq-templates')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRfqTemplates',
    summary: 'DRAFT · GET /api/v1/rfq-templates',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(RfqTemplateDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRfqTemplates(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_getRfqTemplates',
    });
  }

  @Get('me/applications')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getMeApplications',
    summary: 'DRAFT · GET /api/v1/me/applications',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(OpportunityApplicationDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeApplications(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_getMeApplications',
    });
  }

  @Patch('applications/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchApplicationsId',
    summary: 'DRAFT · PATCH /api/v1/applications/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityApplicationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchApplicationsId(@Body() _input: ApplicationPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_patchApplicationsId',
    });
  }

  @Patch('checklist-items/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchChecklistItemsId',
    summary: 'DRAFT · PATCH /api/v1/checklist-items/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ChecklistItemDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchChecklistItemsId(@Body() _input: ChecklistItemPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_patchChecklistItemsId',
    });
  }

  @Get('deals/:id')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getDealsId',
    summary: 'DRAFT · GET /api/v1/deals/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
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
      operationId: 'PlanMatchingPublicController_getDealsId',
    });
  }

  @Get('opportunities/:id')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOpportunitiesId',
    summary: 'DRAFT · GET /api/v1/opportunities/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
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
      operationId: 'PlanMatchingPublicController_getOpportunitiesId',
    });
  }

  @Patch('opportunities/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchOpportunitiesId',
    summary: 'DRAFT · PATCH /api/v1/opportunities/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchOpportunitiesId(@Body() _input: OpportunityPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_patchOpportunitiesId',
    });
  }

  @Patch('quotes/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchQuotesId',
    summary: 'DRAFT · PATCH /api/v1/quotes/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingQuoteDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchQuotesId(@Body() _input: MatchingQuotePatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_patchQuotesId',
    });
  }

  @Get('requests/:id')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRequestsId',
    summary: 'DRAFT · GET /api/v1/requests/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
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
      operationId: 'PlanMatchingPublicController_getRequestsId',
    });
  }

  @Patch('requests/:id')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_patchRequestsId',
    summary: 'DRAFT · PATCH /api/v1/requests/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  patchRequestsId(@Body() _input: MatchingRequestPatchDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_patchRequestsId',
    });
  }

  @Post('deals/:id/confirm')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postDealsIdConfirm',
    summary: 'DRAFT · POST /api/v1/deals/{id}/confirm',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingDealDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postDealsIdConfirm(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postDealsIdConfirm',
    });
  }

  @Post('deals/:id/deliver')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postDealsIdDeliver',
    summary: 'DRAFT · POST /api/v1/deals/{id}/deliver',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingDealDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postDealsIdDeliver(@Body() _input: DealDeliveryInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postDealsIdDeliver',
    });
  }

  @Post('deals/:id/dispute')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postDealsIdDispute',
    summary: 'DRAFT · POST /api/v1/deals/{id}/dispute',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingDealDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postDealsIdDispute(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postDealsIdDispute',
    });
  }

  @Post('deals/:id/pay')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postDealsIdPay',
    summary: 'DRAFT · POST /api/v1/deals/{id}/pay',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanPaymentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postDealsIdPay(@Body() _input: PlanPayInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postDealsIdPay',
    });
  }

  @Post('deals/:id/reviews')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postDealsIdReviews',
    summary: 'DRAFT · POST /api/v1/deals/{id}/reviews',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(DealReviewDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postDealsIdReviews(@Body() _input: DealReviewInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postDealsIdReviews',
    });
  }

  @Get('opportunities/:id/applications')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOpportunitiesIdApplications',
    summary: 'DRAFT · GET /api/v1/opportunities/{id}/applications',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityApplicationDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOpportunitiesIdApplications(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_getOpportunitiesIdApplications',
    });
  }

  @Post('opportunities/:id/applications')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postOpportunitiesIdApplications',
    summary: 'DRAFT · POST /api/v1/opportunities/{id}/applications',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(OpportunityApplicationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postOpportunitiesIdApplications(@Body() _input: OpportunityApplicationInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postOpportunitiesIdApplications',
    });
  }

  @Get('org-center/:orgId/requests')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getOrgCenterOrgidRequests',
    summary: 'DRAFT · GET /api/v1/org-center/{orgId}/requests',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'orgId', type: String })
  @ApiDataResponse(MatchingRequestDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getOrgCenterOrgidRequests(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_getOrgCenterOrgidRequests',
    });
  }

  @Post('quotes/:id/withdraw')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postQuotesIdWithdraw',
    summary: 'DRAFT · POST /api/v1/quotes/{id}/withdraw',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingQuoteDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postQuotesIdWithdraw(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postQuotesIdWithdraw',
    });
  }

  @Post('requests/:id/award')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdAward',
    summary: 'DRAFT · POST /api/v1/requests/{id}/award',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingDealDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postRequestsIdAward(@Body() _input: AwardQuoteInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postRequestsIdAward',
    });
  }

  @Post('requests/:id/cancel')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdCancel',
    summary: 'DRAFT · POST /api/v1/requests/{id}/cancel',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postRequestsIdCancel(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postRequestsIdCancel',
    });
  }

  @Post('requests/:id/close')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdClose',
    summary: 'DRAFT · POST /api/v1/requests/{id}/close',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postRequestsIdClose(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postRequestsIdClose',
    });
  }

  @Get('requests/:id/comparison')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRequestsIdComparison',
    summary: 'DRAFT · GET /api/v1/requests/{id}/comparison',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(PlanExportDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRequestsIdComparison(@Query() _query: ComparisonQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_getRequestsIdComparison',
    });
  }

  @Post('requests/:id/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdPublish',
    summary: 'DRAFT · POST /api/v1/requests/{id}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingRequestDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postRequestsIdPublish(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postRequestsIdPublish',
    });
  }

  @Get('requests/:id/quotes')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getRequestsIdQuotes',
    summary: 'DRAFT · GET /api/v1/requests/{id}/quotes',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingQuoteDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getRequestsIdQuotes() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_getRequestsIdQuotes',
    });
  }

  @Post('requests/:id/quotes')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postRequestsIdQuotes',
    summary: 'DRAFT · POST /api/v1/requests/{id}/quotes',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(MatchingQuoteDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postRequestsIdQuotes(@Body() _input: MatchingQuoteInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postRequestsIdQuotes',
    });
  }

  @Post('reviews/:id/reply')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postReviewsIdReply',
    summary: 'DRAFT · POST /api/v1/reviews/{id}/reply',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(DealReviewDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postReviewsIdReply(@Body() _input: ReviewReplyInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postReviewsIdReply',
    });
  }

  @Post('teams/:id/checklists')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_postTeamsIdChecklists',
    summary: 'DRAFT · POST /api/v1/teams/{id}/checklists',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(SeasonChecklistDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postTeamsIdChecklists(@Body() _input: SeasonChecklistInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_postTeamsIdChecklists',
    });
  }

  @Get('teams/:id/checklists/:checklistId')
  @ApiOperation({
    operationId: 'PlanMatchingPublicController_getTeamsIdChecklistsChecklistid',
    summary: 'DRAFT · GET /api/v1/teams/{id}/checklists/{checklistId}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'checklistId', type: String })
  @ApiDataResponse(SeasonChecklistDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTeamsIdChecklistsChecklistid() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'matching',
      operationId: 'PlanMatchingPublicController_getTeamsIdChecklistsChecklistid',
    });
  }
}
