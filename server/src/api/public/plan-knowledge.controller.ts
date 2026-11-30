import { Body, Controller, Get, Post, Req, Query, Param, Header, HttpCode } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { Public } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Knowledge } from '../../domain/ecosystem/knowledge';
import { Companion } from '../../domain/ecosystem/companion';
import { KnowledgeCardDto, KnowledgeTopicPublicDto } from '../../domain/ecosystem/knowledge.dto';
import { PlanDecisionDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';
@ApiTags('Knowledge')
@Controller('/api/v1')
export class PlanKnowledgePublicController {
  constructor(
    private readonly knowledge: Knowledge,
    private readonly companion: Companion,
    private readonly idem: Idempotency,
  ) {}
  @Get('posts/:id/cards')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanKnowledgePublicController_relatedCards' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto, { array: true })
  relatedCards(@Param('id') id: string, @Query() q: PlanListQueryDto) {
    return this.knowledge.relatedCards(id, q.lang);
  }
  @Get('cards/:slug')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanKnowledgePublicController_getCardsSlug' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async getCardsSlug(@Param('slug') slug: string, @Query() q: PlanListQueryDto) {
    return this.companion.publicCard(slug, q.lang);
  }
  @Get('topics/:slug')
  @Header('Cache-Control', 'no-store')
  @Public()
  @ApiOperation({ operationId: 'PlanKnowledgePublicController_getTopicsSlug' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeTopicPublicDto)
  async getTopicsSlug(@Param('slug') slug: string, @Query() q: PlanListQueryDto) {
    return this.knowledge.publicTopic(slug, q.lang);
  }
  @Get('me/card-reviews')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanKnowledgePublicController_reviews' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto, { page: true })
  async reviews(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.knowledge.reviews(req.principal!, q);
  }
  @Get('card-reviews/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanKnowledgePublicController_reviewCard' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async reviewCard(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.knowledge.reviews(req.principal!, new PlanListQueryDto(), id);
  }
  @Post('card-reviews/:id/decide')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgePublicController_decide' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async decide(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanDecisionDto) {
    await this.knowledge.reviews(req.principal!, new PlanListQueryDto(), id);
    return planWrite(this.idem, req, async () =>
      this.knowledge.review(req.principal!, id, input, auditActor(req)),
    );
  }
}
