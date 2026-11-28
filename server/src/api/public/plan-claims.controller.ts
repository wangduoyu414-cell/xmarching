import { sha256 } from '../../common/crypto';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import { EcosystemClaims } from '../../domain/ecosystem/claims';
import { ClaimRevokeDto } from '../../domain/ecosystem/claims.dto';
import { PlanMutation } from '../../common/plan-mutation';
import { Controller, Body, Query, Get, Post, HttpCode, Req, Param } from '@nestjs/common';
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
  constructor(
    private readonly claims: EcosystemClaims,
    private readonly idem: Idempotency,
  ) {}
  @Post('claim-intents')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_postClaimIntents',
    summary: 'POST /api/v1/claim-intents',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Public()
  @HttpCode(200)
  @ApiDataResponse(ClaimIntentDto)
  async postClaimIntents(@Req() req: HttpRequest, @Body() input: ClaimIntentInputDto) {
    return (
      await this.idem.execute(
        'claim-intents:' + sha256(req.ip ?? ''),
        req.get('Idempotency-Key') ?? '',
        input,
        async () => ({ httpStatus: 200, body: await this.claims.createIntent(input) }),
      )
    ).body;
  }

  @Post('claims')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_postClaims',
    summary: 'POST /api/v1/claims',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiDataResponse(ClaimDto)
  @TransactionalAudit()
  postClaims(@Req() req: HttpRequest, @Body() input: ClaimInputDto) {
    return planWrite(this.idem, req, () =>
      this.claims.createClaim(req.principal!, input, auditActor(req)),
    );
  }

  @Post('verifications')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_postVerifications',
    summary: 'POST /api/v1/verifications',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @HttpCode(200)
  @ApiDataResponse(VerificationApplicationDto)
  @TransactionalAudit()
  postVerifications(@Req() req: HttpRequest, @Body() input: VerificationApplicationInputDto) {
    return planWrite(this.idem, req, () =>
      this.claims.createVerification(req.principal!, input, auditActor(req)),
    );
  }

  @Get('me/claims')
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_getMeClaims',
    summary: 'GET /api/v1/me/claims',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClaimDto, { page: true })
  getMeClaims(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.claims.list(req.principal!, 'claims', query);
  }

  @Get('me/verifications')
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_getMeVerifications',
    summary: 'GET /api/v1/me/verifications',
    description: '认证与认领按权限、版本和有效期审核；证明材料仅本人和授权运营可读。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(VerificationApplicationDto, { page: true })
  getMeVerifications(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.claims.list(req.principal!, 'verifications', query);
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

  @Post('claims/:id/withdraw')
  @ApiOperation({ operationId: 'PlanClaimsPublicController_postClaimsIdWithdraw' })
  @PlanMutation()
  @HttpCode(200)
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ClaimDto)
  @TransactionalAudit()
  withdraw(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ClaimRevokeDto) {
    return planWrite(this.idem, req, () =>
      this.claims.withdraw(req.principal!, id, input, auditActor(req)),
    );
  }
}
