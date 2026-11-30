import { Sponsored } from '../../common/sponsored';
import { Response } from 'express';
import { AnnualReviews } from '../../domain/ecosystem/annual-reviews';
import { ApiAnnualFile, annualPoster, sendAnnualFile } from '../../domain/ecosystem/annual-export';
import { AnnualReadQueryDto, YearbookTeamPatchDto } from '../../domain/ecosystem/graph.dto';
import { sha256 } from '../../common/crypto';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { planWrite } from '../../common/plan-mutation';
import { EcosystemClaims } from '../../domain/ecosystem/claims';
import { ClaimRevokeDto } from '../../domain/ecosystem/claims.dto';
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
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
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
import { Settings } from '../../domain/site/settings';

@ApiTags('Plan · claims · public')
@Controller('/api/v1')
export class PlanClaimsPublicController {
  constructor(
    private readonly claims: EcosystemClaims,
    private readonly annual: AnnualReviews,
    private readonly idem: Idempotency,
    private readonly settings: Settings,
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
  @Header('Cache-Control', 'no-store')
  async getMeClaims(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.claims.list(req.principal!, 'claims', query, await this.settings.language(req));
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
    summary: 'GET /api/v1/me/annual-reviews/{year}',
    description: '年度回顾按当前权限读取，公开年鉴须经后台发布。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @ApiParam({ name: 'year', type: String })
  @ApiDataResponse(AnnualReviewDto)
  getMeAnnualReviewsYear(
    @Req() req: HttpRequest,
    @Param('year') year: string,
    @Query() query: AnnualReadQueryDto,
  ) {
    return this.annual.mine(
      req.principal!,
      year,
      query,
      query.lang ?? req.headers['accept-language'],
    );
  }

  @Sponsored('YEARBOOK')
  @Get('yearbook/:year')
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_getYearbookYear',
    summary: 'GET /api/v1/yearbook/{year}',
    description: '年度回顾按当前权限读取，公开年鉴须经后台发布。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiParam({ name: 'year', type: String })
  @ApiDataResponse(YearbookDto)
  getYearbookYear(
    @Req() req: HttpRequest,
    @Param('year') year: string,
    @Query() query: AnnualReadQueryDto,
  ) {
    return this.annual.yearbook(undefined, year, query.lang ?? req.headers['accept-language']);
  }

  @Get('teams/:id/annual-reviews/:year')
  @ApiOperation({
    operationId: 'PlanClaimsPublicController_getTeamsIdAnnualReviewsYear',
    summary: 'GET /api/v1/teams/{id}/annual-reviews/{year}',
    description: '年度回顾按当前权限读取，公开年鉴须经后台发布。',
  })
  @ApiExtension('x-implementation', 'implemented')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiParam({ name: 'id', type: String })
  @ApiParam({ name: 'year', type: String })
  @ApiDataResponse(AnnualReviewDto)
  getTeamsIdAnnualReviewsYear(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('year') year: string,
    @Query() query: AnnualReadQueryDto,
  ) {
    return this.annual.team(year, id, query.lang ?? req.headers['accept-language']);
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

  @Patch('teams/:id/annual-reviews/:year')
  @PlanMutation()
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
  @Get('yearbook/:year/pdf')
  @Public()
  @ApiExtension('x-implementation', 'implemented')
  @ApiAnnualFile()
  async yearbookPdf(
    @Req() req: HttpRequest,
    @Param('year') year: string,
    @Query() query: AnnualReadQueryDto,
    @Res() res: Response,
  ) {
    await this.annual.limitExport(req.ip ?? 'unknown');
    sendAnnualFile(
      res,
      await this.annual.pdf(
        await this.annual.yearbook(undefined, year, query.lang ?? req.headers['accept-language']),
      ),
      'yearbook-' + year + '.pdf',
    );
  }
  @Get('me/annual-reviews/:year/pdf')
  @ApiExtension('x-implementation', 'implemented')
  @ApiAnnualFile()
  async myAnnualPdf(
    @Req() req: HttpRequest,
    @Param('year') year: string,
    @Query() query: AnnualReadQueryDto,
    @Res() res: Response,
  ) {
    await this.annual.limitExport(req.principal!.id);
    sendAnnualFile(
      res,
      await this.annual.pdf(
        await this.annual.mine(
          req.principal!,
          year,
          query,
          query.lang ?? req.headers['accept-language'],
        ),
      ),
      'annual-review-' + year + '.pdf',
    );
  }
  @Get('me/annual-reviews/:year/poster')
  @ApiExtension('x-implementation', 'implemented')
  @ApiAnnualFile('image/png')
  async myAnnualPoster(
    @Req() req: HttpRequest,
    @Param('year') year: string,
    @Query() query: AnnualReadQueryDto,
    @Res() res: Response,
  ) {
    await this.annual.limitExport(req.principal!.id);
    sendAnnualFile(
      res,
      await annualPoster(
        await this.annual.mine(
          req.principal!,
          year,
          query,
          query.lang ?? req.headers['accept-language'],
        ),
      ),
      'annual-review-' + year + '.png',
      'image/png',
    );
  }
}
