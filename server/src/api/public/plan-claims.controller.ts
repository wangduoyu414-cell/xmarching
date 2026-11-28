import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  VerificationApplicationInputDto,
  VerificationApplicationDto,
  ClaimInputDto,
  ClaimDto,
  ClaimIntentInputDto,
  ClaimIntentDto,
} from '../../domain/ecosystem/claims.dto';
import { AnnualReviewDto, YearbookDto } from '../../domain/ecosystem/graph.dto';
import { PlanListQueryDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · claims · public')
@Controller('/api/v1')
export class PlanClaimsPublicController {
  @Post('claim-intents')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_postClaimIntents',
    summary: 'DRAFT · POST /api/v1/claim-intents',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @HttpCode(200)
  @ApiDataResponse(ClaimIntentDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postClaimIntents(@Body() _input: ClaimIntentInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsPublicController_postClaimIntents',
    });
  }

  @Post('claims')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_postClaims',
    summary: 'DRAFT · POST /api/v1/claims',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(ClaimDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postClaims(@Body() _input: ClaimInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsPublicController_postClaims',
    });
  }

  @Post('verifications')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_postVerifications',
    summary: 'DRAFT · POST /api/v1/verifications',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(VerificationApplicationDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postVerifications(@Body() _input: VerificationApplicationInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsPublicController_postVerifications',
    });
  }

  @Get('me/claims')
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_getMeClaims',
    summary: 'DRAFT · GET /api/v1/me/claims',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ClaimDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeClaims(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsPublicController_getMeClaims',
    });
  }

  @Get('me/verifications')
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_getMeVerifications',
    summary: 'DRAFT · GET /api/v1/me/verifications',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(VerificationApplicationDto, { page: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeVerifications(@Query() _query: PlanListQueryDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsPublicController_getMeVerifications',
    });
  }

  @Get('me/annual-reviews/:year')
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_getMeAnnualReviewsYear',
    summary: 'DRAFT · GET /api/v1/me/annual-reviews/{year}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiParam({ name: 'year', type: String })
  @ApiDataResponse(AnnualReviewDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeAnnualReviewsYear() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsPublicController_getMeAnnualReviewsYear',
    });
  }

  @Get('yearbook/:year')
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_getYearbookYear',
    summary: 'DRAFT · GET /api/v1/yearbook/{year}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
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
      operationId: 'PlanClaimsPublicController_getYearbookYear',
    });
  }

  @Get('teams/:id/annual-reviews/:year')
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_getTeamsIdAnnualReviewsYear',
    summary: 'DRAFT · GET /api/v1/teams/{id}/annual-reviews/{year}',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'year', type: String })
  @ApiDataResponse(AnnualReviewDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getTeamsIdAnnualReviewsYear() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'claims',
      operationId: 'PlanClaimsPublicController_getTeamsIdAnnualReviewsYear',
    });
  }
}
