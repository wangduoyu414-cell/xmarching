import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiExtension, ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Idempotency } from '../../common/redis-tools';
import { CommunityInteractions } from '../../domain/ecosystem/community-interactions';
import { CommunityModeration } from '../../domain/ecosystem/moderation';
import {
  AppealDto,
  AppealInputDto,
  CommunityReportDto,
  CommunityReportInputDto,
  ModerationCaseDto,
  ModerationDecisionInputDto,
  ModeratorCaseDto,
  ModeratorCasesQueryDto,
  SanctionDto,
} from '../../domain/ecosystem/moderation.dto';
import { PlanListQueryDto } from '../../domain/ecosystem/shared.dto';
@ApiTags('Plan · moderation · public')
@Controller('/api/v1')
export class PlanModerationPublicController {
  constructor(
    private readonly moderation: CommunityModeration,
    private readonly interactions: CommunityInteractions,
    private readonly idem: Idempotency,
  ) {}
  @Post('reports')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanModerationPublicController_postReports',
    summary: 'POST /reports',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CommunityReportDto)
  postReports(@Req() req: HttpRequest, @Body() input: CommunityReportInputDto) {
    return planWrite(this.idem, req, () =>
      this.interactions.report(req.principal!, input, auditActor(req)),
    );
  }
  @Post('moderation-cases/:id/appeal')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationPublicController_postModerationCasesIdAppeal',
    summary: 'POST /moderation-cases/:id/appeal',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(AppealDto)
  postModerationCasesIdAppeal(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: AppealInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.moderation.appeal(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('me/sanctions')
  @ApiOperation({
    operationId: 'PlanModerationPublicController_getMeSanctions',
    summary: 'GET /me/sanctions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(SanctionDto, { page: true })
  getMeSanctions(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.moderation.list(req.principal!, 'sanctions', query);
  }
  @Get('me/moderation-cases')
  @ApiOperation({
    operationId: 'PlanModerationPublicController_getMeModerationCases',
    summary: 'GET /me/moderation-cases',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModerationCaseDto, { page: true })
  getMeModerationCases(@Req() req: HttpRequest, @Query() query: PlanListQueryDto) {
    return this.moderation.list(req.principal!, 'cases', query);
  }
  @Get('me/moderation-cases/:id')
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationPublicController_getMeModerationCasesId',
    summary: 'GET /me/moderation-cases/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModerationCaseDto)
  getMeModerationCasesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.moderation.detail(req.principal!, 'cases', id);
  }
  @Get('spaces/:spaceId/moderation-cases')
  @ApiParam({ name: 'spaceId', type: String })
  @ApiOperation({
    operationId: 'PlanModerationPublicController_getSpaceModerationCases',
    summary: '版主查看分区审核队列',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModeratorCaseDto, { page: true })
  spaceCases(
    @Req() req: HttpRequest,
    @Param('spaceId') spaceId: string,
    @Query() q: ModeratorCasesQueryDto,
  ) {
    return this.moderation.moderatorCases(req.principal!, spaceId, q);
  }
  @Post('spaces/:spaceId/moderation-cases/:id/decide')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiParam({ name: 'spaceId', type: String })
  @ApiParam({ name: 'id', type: String })
  @ApiOperation({
    operationId: 'PlanModerationPublicController_decideSpaceModerationCase',
    summary: '版主通过、隐藏或上报分区内容',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ModeratorCaseDto)
  spaceDecision(
    @Req() req: HttpRequest,
    @Param('spaceId') spaceId: string,
    @Param('id') id: string,
    @Body() input: ModerationDecisionInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.moderation.moderatorDecide(req.principal!, spaceId, id, input, auditActor(req)),
    );
  }
}
