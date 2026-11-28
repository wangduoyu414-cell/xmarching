import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  VerificationApplicationDto,
  ClaimDto,
  ClaimIntentDto,
} from '../../domain/ecosystem/claims.dto';
import {
  AnnualReviewDto,
  YearbookDto,
  AnnualReviewGenerateDto,
} from '../../domain/ecosystem/graph.dto';
import {
  PlanReasonDto,
  PlanVersionDto,
  PlanDecisionDto,
  PlanListQueryDto,
} from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · claims · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanClaimsAdminController {
  @Get('annual-reviews')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getAnnualReviews',
    summary: 'DRAFT · GET /api/admin/v1/annual-reviews',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:read')
  @ApiDataResponse(AnnualReviewDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getAnnualReviews(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_getAnnualReviews',
    });
  }

  @Get('claim-intents')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getClaimIntents',
    summary: 'DRAFT · GET /api/admin/v1/claim-intents',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:read')
  @ApiDataResponse(ClaimIntentDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getClaimIntents(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_getClaimIntents',
    });
  }

  @Get('claims')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getClaims',
    summary: 'DRAFT · GET /api/admin/v1/claims',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:read')
  @ApiDataResponse(ClaimDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getClaims(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_getClaims',
    });
  }

  @Get('verifications')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getVerifications',
    summary: 'DRAFT · GET /api/admin/v1/verifications',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:read')
  @ApiDataResponse(VerificationApplicationDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getVerifications(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_getVerifications',
    });
  }

  @Post('annual-reviews/generate')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_postAnnualReviewsGenerate',
    summary: 'DRAFT · POST /api/admin/v1/annual-reviews/generate',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiDataResponse(AnnualReviewDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postAnnualReviewsGenerate(@Body() _input: AnnualReviewGenerateDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_postAnnualReviewsGenerate',
    });
  }

  @Get('claim-intents/:id')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getClaimIntentsId',
    summary: 'DRAFT · GET /api/admin/v1/claim-intents/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClaimIntentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getClaimIntentsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_getClaimIntentsId',
    });
  }

  @Get('claims/:id')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getClaimsId',
    summary: 'DRAFT · GET /api/admin/v1/claims/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClaimDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getClaimsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_getClaimsId',
    });
  }

  @Get('verifications/:id')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getVerificationsId',
    summary: 'DRAFT · GET /api/admin/v1/verifications/{id}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(VerificationApplicationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getVerificationsId() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_getVerificationsId',
    });
  }

  @Get('yearbook/:year')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getYearbookYear',
    summary: 'DRAFT · GET /api/admin/v1/yearbook/{year}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:read')
  @ApiParam({ name: 'year', type: String })
  @ApiDataResponse(YearbookDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getYearbookYear() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_getYearbookYear',
    });
  }

  @Post('claim-intents/:id/handle')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_postClaimIntentsIdHandle',
    summary: 'DRAFT · POST /api/admin/v1/claim-intents/{id}/handle',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClaimIntentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postClaimIntentsIdHandle(@Body() _input: PlanReasonDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_postClaimIntentsIdHandle',
    });
  }

  @Post('claims/:id/review')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_postClaimsIdReview',
    summary: 'DRAFT · POST /api/admin/v1/claims/{id}/review',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClaimDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postClaimsIdReview(@Body() _input: PlanDecisionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_postClaimsIdReview',
    });
  }

  @Post('verifications/:id/review')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_postVerificationsIdReview',
    summary: 'DRAFT · POST /api/admin/v1/verifications/{id}/review',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(VerificationApplicationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postVerificationsIdReview(@Body() _input: PlanDecisionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_postVerificationsIdReview',
    });
  }

  @Post('yearbook/:year/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_postYearbookYearPublish',
    summary: 'DRAFT · POST /api/admin/v1/yearbook/{year}/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiParam({ name: 'year', type: String })
  @ApiDataResponse(YearbookDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postYearbookYearPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsAdminController_postYearbookYearPublish',
    });
  }
}
