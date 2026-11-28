import { Response } from 'express';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import { EcosystemClaims } from '../../domain/ecosystem/claims';
import { ClaimRevokeDto, VerificationReviewDto } from '../../domain/ecosystem/claims.dto';
import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, HttpCode, Req, Param, Res } from '@nestjs/common';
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
  constructor(
    private readonly claims: EcosystemClaims,
    private readonly idem: Idempotency,
  ) {}
  @Get('claim-intents/export')
  @ApiOperation({ operationId: 'PlanClaimsAdminController_getClaimIntentsExport' })
  @RequirePermissions('ecosystem_claims:read')
  @ApiExtension('x-implementation', 'implemented')
  @ApiXlsxResponse()
  @TransactionalAudit()
  async exportIntents(
    @Req() req: HttpRequest,
    @Query() query: PlanListQueryDto,
    @Res() res: Response,
  ) {
    sendWorkbook(
      res,
      'claim-intents',
      await this.claims.exportIntents(req.principal!, query, auditActor(req)),
    );
  }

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
    summary: 'GET /api/admin/v1/claim-intents',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_claims:read')
  @ApiDataResponse(ClaimIntentDto, { page: true })
  getClaimIntents(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.claims.list(req.principal!, 'intents', query);
  }

  @Get('claims')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getClaims',
    summary: 'GET /api/admin/v1/claims',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_claims:read')
  @ApiDataResponse(ClaimDto, { page: true })
  getClaims(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.claims.list(req.principal!, 'claims', query);
  }

  @Get('verifications')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getVerifications',
    summary: 'GET /api/admin/v1/verifications',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_claims:read')
  @ApiDataResponse(VerificationApplicationDto, { page: true })
  getVerifications(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.claims.list(req.principal!, 'verifications', query);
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
    summary: 'GET /api/admin/v1/claim-intents/{id}',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_claims:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClaimIntentDto)
  getClaimIntentsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.claims.detail(req.principal!, 'intents', id);
  }

  @Get('claims/:id')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getClaimsId',
    summary: 'GET /api/admin/v1/claims/{id}',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_claims:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClaimDto)
  getClaimsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.claims.detail(req.principal!, 'claims', id);
  }

  @Get('verifications/:id')
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_getVerificationsId',
    summary: 'GET /api/admin/v1/verifications/{id}',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_claims:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(VerificationApplicationDto)
  getVerificationsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.claims.detail(req.principal!, 'verifications', id);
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
    summary: 'POST /api/admin/v1/claim-intents/{id}/handle',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClaimIntentDto)
  @TransactionalAudit()
  postClaimIntentsIdHandle(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanReasonDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.claims.handleIntent(req.principal!, id, input.reason, auditActor(req)),
    );
  }

  @Post('claims/:id/review')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_postClaimsIdReview',
    summary: 'POST /api/admin/v1/claims/{id}/review',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ClaimDto)
  @TransactionalAudit()
  postClaimsIdReview(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanDecisionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.claims.reviewClaim(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('verifications/:id/review')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsAdminController_postVerificationsIdReview',
    summary: 'POST /api/admin/v1/verifications/{id}/review',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(VerificationApplicationDto)
  @TransactionalAudit()
  postVerificationsIdReview(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: VerificationReviewDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.claims.reviewVerification(req.principal!, id, input, auditActor(req)),
    );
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

  @Post('claims/:id/revoke')
  @ApiOperation({ operationId: 'PlanClaimsAdminController_postClaimsIdRevoke' })
  @PlanMutation()
  @HttpCode(200)
  @RequirePermissions('ecosystem_claims:write')
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClaimDto)
  @TransactionalAudit()
  revokeClaim(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ClaimRevokeDto) {
    return planWrite(this.idem, req, () =>
      this.claims.withdraw(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('verifications/:id/revoke')
  @ApiOperation({ operationId: 'PlanClaimsAdminController_postVerificationsIdRevoke' })
  @PlanMutation()
  @HttpCode(200)
  @RequirePermissions('ecosystem_claims:write')
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(VerificationApplicationDto)
  @TransactionalAudit()
  revokeVerification(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ClaimRevokeDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.claims.revokeVerification(req.principal!, id, input, auditActor(req)),
    );
  }
}
