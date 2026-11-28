import { AnnualReviews } from '../../domain/ecosystem/annual-reviews';
import { ApiAnnualFile, sendAnnualFile } from '../../domain/ecosystem/annual-export';
import {
  AnnualReadQueryDto,
  YearbookTeamPatchDto,
  ShareTargetDto,
} from '../../domain/ecosystem/graph.dto';
import { Response } from 'express';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import { EcosystemClaims } from '../../domain/ecosystem/claims';
import { ClaimRevokeDto, VerificationReviewDto } from '../../domain/ecosystem/claims.dto';
import { PlanMutation } from '../../common/plan-mutation';
import {
  Controller,
  Body,
  Query,
  Get,
  Post,
  HttpCode,
  Req,
  Param,
  Res,
  Header,
  Patch,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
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
    private readonly annual: AnnualReviews,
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
    summary: 'GET /api/admin/v1/annual-reviews',
    description: '生成、预览与发布年度回顾；个人回顾始终私密。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_claims:read')
  @ApiDataResponse(AnnualReviewDto, { page: true })
  getAnnualReviews(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.annual.list(req.principal!, query);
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
    summary: 'POST /api/admin/v1/annual-reviews/generate',
    description: '生成、预览与发布年度回顾；个人回顾始终私密。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiDataResponse(AnnualReviewDto)
  @TransactionalAudit()
  postAnnualReviewsGenerate(@Req() req: HttpRequest, @Body() input: AnnualReviewGenerateDto) {
    return planWrite(this.idem, req, () =>
      this.annual.generate(req.principal!, input, auditActor(req)),
    );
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
    summary: 'GET /api/admin/v1/yearbook/{year}',
    description: '生成、预览与发布年度回顾；个人回顾始终私密。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_claims:read')
  @ApiParam({ name: 'year', type: String })
  @ApiDataResponse(YearbookDto)
  getYearbookYear(
    @Req() req: HttpRequest,
    @Param('year') year: string,
    @Query() query: AnnualReadQueryDto,
  ) {
    return this.annual.yearbook(req.principal!, year, query.lang ?? req.headers['accept-language']);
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
    summary: 'POST /api/admin/v1/yearbook/{year}/publish',
    description: '生成、预览与发布年度回顾；个人回顾始终私密。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_claims:write')
  @HttpCode(200)
  @ApiParam({ name: 'year', type: String })
  @ApiDataResponse(YearbookDto)
  @TransactionalAudit()
  postYearbookYearPublish(
    @Req() req: HttpRequest,
    @Param('year') year: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.annual.publish(req.principal!, year, input.version, auditActor(req)),
    );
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

  @Get('annual-reviews/subjects')
  @RequirePermissions('ecosystem_claims:read')
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ShareTargetDto, { array: true })
  subjects(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.annual.subjects(req.principal!, query);
  }

  @Get('annual-reviews/:id')
  @RequirePermissions('ecosystem_claims:read')
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiDataResponse(AnnualReviewDto)
  annualDetail(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.annual.detail(req.principal!, id);
  }

  @Get('annual-reviews/:id/pdf')
  @RequirePermissions('ecosystem_claims:read')
  @ApiExtension('x-implementation', 'implemented')
  @ApiAnnualFile()
  async annualPdf(@Req() req: HttpRequest, @Param('id') id: string, @Res() res: Response) {
    await this.annual.limitExport(req.principal!.id);
    sendAnnualFile(
      res,
      await this.annual.pdf(await this.annual.detail(req.principal!, id)),
      'annual-review.pdf',
    );
  }
  @Get('yearbook/:year/pdf')
  @RequirePermissions('ecosystem_claims:read')
  @ApiExtension('x-implementation', 'implemented')
  @ApiAnnualFile()
  async yearbookPdf(
    @Req() req: HttpRequest,
    @Param('year') year: string,
    @Query() query: AnnualReadQueryDto,
    @Res() res: Response,
  ) {
    await this.annual.limitExport(req.principal!.id);
    sendAnnualFile(
      res,
      await this.annual.pdf(
        await this.annual.yearbook(
          req.principal!,
          year,
          query.lang ?? req.headers['accept-language'],
        ),
      ),
      'yearbook-' + year + '.pdf',
    );
  }
  @Post('yearbook/:year/generate')
  @PlanMutation()
  @HttpCode(200)
  @RequirePermissions('ecosystem_claims:write')
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(YearbookDto)
  @TransactionalAudit()
  generateYearbook(@Req() req: HttpRequest, @Param('year') year: string) {
    return planWrite(this.idem, req, () =>
      this.annual.generateBook(req.principal!, year, auditActor(req)),
    );
  }
  @Post('yearbook/:year/hide')
  @PlanMutation()
  @HttpCode(200)
  @RequirePermissions('ecosystem_claims:write')
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(YearbookDto)
  @TransactionalAudit()
  hideYearbook(
    @Req() req: HttpRequest,
    @Param('year') year: string,
    @Body() input: ClaimRevokeDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.annual.publish(req.principal!, year, input.version, auditActor(req), true, input.reason),
    );
  }
  @Patch('teams/:id/annual-reviews/:year')
  @PlanMutation()
  @RequirePermissions('ecosystem_claims:write')
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AnnualReviewDto)
  @TransactionalAudit()
  editTeamAnnual(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('year') year: string,
    @Body() input: YearbookTeamPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.annual.editTeam(req.principal!, id, year, input, auditActor(req)),
    );
  }
}
