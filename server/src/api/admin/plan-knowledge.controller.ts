import {
  Body,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Req,
  Query,
  Param,
  Header,
  HttpCode,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { Knowledge } from '../../domain/ecosystem/knowledge';
import {
  KnowledgeReviewerDto,
  KnowledgeCardDto,
  KnowledgeTopicDto,
  KnowledgeCardInputDto,
  KnowledgeCardPatchDto,
  KnowledgeTopicInputDto,
  KnowledgeTopicPatchDto,
  KnowledgeReviewAssignDto,
  KnowledgeDraftInputDto,
} from '../../domain/ecosystem/knowledge.dto';
import { PlanVersionDto, PlanOkDto, PlanListQueryDto } from '../../domain/ecosystem/shared.dto';
@ApiTags('Knowledge')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanKnowledgeAdminController {
  @Get('card-reviewers')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_reviewers' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeReviewerDto, { array: true })
  reviewers(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.knowledge.reviewers(req.principal!, q);
  }
  constructor(
    private readonly knowledge: Knowledge,
    private readonly idem: Idempotency,
  ) {}
  @Get('cards')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_getCards' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto, { page: true })
  async getCards(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.knowledge.list(req.principal!, q);
  }
  @Get('cards/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_getCardsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async getCardsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.knowledge.list(req.principal!, new PlanListQueryDto(), id);
  }
  @Post('cards')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_postCards' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async postCards(@Req() req: HttpRequest, @Body() input: KnowledgeCardInputDto) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.save(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('cards/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_patchCardsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async patchCardsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: KnowledgeCardPatchDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('cards/:id/publish')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_postCardsIdPublish' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async postCardsIdPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.publish(req.principal!, id, input.version, auditActor(req)),
    );
  }
  @Delete('cards/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_deleteCardsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  async deleteCardsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, async () => {
      await this.knowledge.publish(req.principal!, id, input.version, auditActor(req), true);
      return { ok: true };
    });
  }
  @Post('cards/:id/unpublish')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_unpublishCards' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async unpublishCards(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.publish(req.principal!, id, input.version, auditActor(req), true),
    );
  }
  @Get('topics')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_getTopics' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeTopicDto, { page: true })
  async getTopics(@Req() req: HttpRequest, @Query() q: PlanListQueryDto) {
    return this.knowledge.topics(req.principal!, q);
  }
  @Get('topics/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:read')
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_getTopicsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeTopicDto)
  async getTopicsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.knowledge.topics(req.principal!, new PlanListQueryDto(), id);
  }
  @Post('topics')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_postTopics' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeTopicDto)
  async postTopics(@Req() req: HttpRequest, @Body() input: KnowledgeTopicInputDto) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.saveTopic(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('topics/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_patchTopicsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeTopicDto)
  async patchTopicsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: KnowledgeTopicPatchDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.saveTopic(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('topics/:id/publish')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_postTopicsIdPublish' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeTopicDto)
  async postTopicsIdPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.publishTopic(req.principal!, id, input.version, auditActor(req)),
    );
  }
  @Delete('topics/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_deleteTopicsId' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  async deleteTopicsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, async () => {
      await this.knowledge.publishTopic(req.principal!, id, input.version, auditActor(req), true);
      return { ok: true };
    });
  }
  @Post('topics/:id/unpublish')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_unpublishTopics' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeTopicDto)
  async unpublishTopics(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.publishTopic(req.principal!, id, input.version, auditActor(req), true),
    );
  }
  @Post('cards/:id/assign')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_assign' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async assign(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: KnowledgeReviewAssignDto,
  ) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.assign(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('cards/draft')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_knowledge:write')
  @PlanMutation()
  @TransactionalAudit()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanKnowledgeAdminController_draft' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(KnowledgeCardDto)
  async draft(@Req() req: HttpRequest, @Body() input: KnowledgeDraftInputDto) {
    return planWrite(this.idem, req, async () =>
      this.knowledge.draft(req.principal!, input, auditActor(req)),
    );
  }
}
