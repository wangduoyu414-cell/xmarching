import { Controller, Get, Post, Req, Param, Query, Body, Header, HttpCode } from '@nestjs/common';
import { ApiOperation, ApiExtension, ApiTags } from '@nestjs/swagger';
import { ApiDataResponse } from '../../common/openapi';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { Companion } from '../../domain/ecosystem/companion';
import {
  KnowledgeAskDto,
  CompanionQueryDto,
  CompanionTurnDto,
  CompanionSessionDto,
  CompanionTaskDto,
  CompanionReplyDto,
  CompanionUsageDto,
} from '../../domain/ecosystem/companion.dto';
@ApiTags('Plan · companion · public')
@Controller('/api/v1')
export class PlanCompanionPublicController {
  constructor(
    private readonly companion: Companion,
    private readonly idem: Idempotency,
  ) {}
  @Post('knowledge/ask')
  @HttpCode(200)
  @PlanMutation()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanCompanionPublicController_ask',
    summary: 'AI answer from public selected answers and verified cards only',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionTurnDto)
  async ask(@Req() req: HttpRequest, @Body() input: KnowledgeAskDto) {
    const turn = await planWrite(this.idem, req, () =>
      this.companion.answer(req.principal!, input, req.get('Idempotency-Key')!),
    );
    return this.companion.replay(req.principal!, turn.sessionId, turn.id);
  }
  @Get('companion/usage')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanCompanionPublicController_usage' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionUsageDto)
  usage(@Req() req: HttpRequest) {
    return this.companion.usage(req.principal!);
  }
  @Get('companion/sessions')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanCompanionPublicController_sessions' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionSessionDto, { page: true })
  sessions(@Req() req: HttpRequest, @Query() q: CompanionQueryDto) {
    return this.companion.history(req.principal!, undefined, q);
  }
  @Get('companion/sessions/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanCompanionPublicController_session' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionSessionDto)
  session(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.companion.history(req.principal!, id);
  }
  @Get('me/companion-handoffs')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanCompanionPublicController_tasks' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionTaskDto, { page: true })
  tasks(@Req() req: HttpRequest, @Query() q: CompanionQueryDto) {
    return this.companion.tasks(req.principal!, q);
  }
  @Get('companion/handoffs/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanCompanionPublicController_task' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionTaskDto)
  task(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.companion.tasks(req.principal!, new CompanionQueryDto(), id);
  }
  @Post('companion/handoffs/:id/reply')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanCompanionPublicController_reply' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionTaskDto)
  reply(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: CompanionReplyDto) {
    return planWrite(this.idem, req, () =>
      this.companion.reply(req.principal!, id, input, auditActor(req)),
    );
  }
}
