import {
  Controller,
  Body,
  Query,
  Get,
  Post,
  Patch,
  HttpCode,
  Param,
  Req,
  Header,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiExtension,
  ApiResponse,
  ApiExtraModels,
  getSchemaPath,
} from '@nestjs/swagger';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';

import { Live } from '../../domain/ecosystem/live';
import { PlanVersionDto } from '../../domain/ecosystem/shared.dto';
import {
  LiveSessionInputDto,
  LiveSessionPatchDto,
  LiveSessionDto,
  LiveJoinDto,
  LiveAttendanceInputDto,
  LiveAttendanceDto,
  LiveQueryDto,
  LiveMicInputDto,
  LiveMessageInputDto,
  LiveMessageDto,
  LiveModerationDto,
  LivePresentationInputDto,
  CompanionMessageInputDto,
  CompanionEventDto,
  CompanionHandoffInputDto,
  CompanionHandoffDto,
  ImUserSigDto,
  ImChannelDto,
} from '../../domain/ecosystem/live.dto';

@ApiTags('Plan · live · public')
@Controller('/api/v1')
export class PlanLivePublicController {
  constructor(
    private readonly live: Live,
    private readonly idem: Idempotency,
  ) {}
  @Get('live')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanLivePublicController_getLive', summary: 'GET /live' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto, { page: true })
  getLive(@Req() req: HttpRequest, @Query() query: LiveQueryDto) {
    return this.live.list(req.principal!, query);
  }
  @Post('live')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanLivePublicController_postLive', summary: 'POST /live' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  postLive(@Req() req: HttpRequest, @Body() input: LiveSessionInputDto) {
    return planWrite(this.idem, req, () => this.live.save(req.principal!, input, auditActor(req)));
  }
  @Get('live/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanLivePublicController_getLiveId', summary: 'GET /live/:id' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  getLiveId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.live.list(req.principal!, new LiveQueryDto(), id);
  }
  @Patch('live/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanLivePublicController_patchLiveId', summary: 'PATCH /live/:id' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  patchLiveId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LiveSessionPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.live.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('live/:id/start')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanLivePublicController_startLive',
    summary: 'POST /live/:id/start',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  startLive(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanVersionDto) {
    return planWrite(this.idem, req, () =>
      this.live.transition(req.principal!, id, 'start', input, auditActor(req)),
    );
  }
  @Post('live/:id/end')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanLivePublicController_endLive', summary: 'POST /live/:id/end' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  endLive(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanVersionDto) {
    return planWrite(this.idem, req, () =>
      this.live.transition(req.principal!, id, 'end', input, auditActor(req)),
    );
  }
  @Post('live/:id/cancel')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanLivePublicController_cancelLive',
    summary: 'POST /live/:id/cancel',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  cancelLive(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanVersionDto) {
    return planWrite(this.idem, req, () =>
      this.live.transition(req.principal!, id, 'cancel', input, auditActor(req)),
    );
  }
  @Get('live/:id/attendance')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanLivePublicController_attendance',
    summary: 'GET /live/:id/attendance',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveAttendanceDto, { page: true })
  attendance(@Req() req: HttpRequest, @Param('id') id: string, @Query() query: LiveQueryDto) {
    return this.live.attendanceList(req.principal!, id, query);
  }
  @Post('live/:id/mic')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanLivePublicController_mic', summary: 'POST /live/:id/mic' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveAttendanceDto)
  mic(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: LiveMicInputDto) {
    return planWrite(this.idem, req, () =>
      this.live.mic(req.principal!, id, input, auditActor(req)),
    );
  }
  @Patch('live/:id/presentation')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanLivePublicController_presentation',
    summary: 'PATCH /live/:id/presentation',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  presentation(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LivePresentationInputDto,
  ) {
    return planWrite(this.idem, req, () => this.live.presentation(req.principal!, id, input));
  }
  @Get('live/:id/messages')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanLivePublicController_messages',
    summary: 'GET /live/:id/messages',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveMessageDto, { page: true })
  messages(@Req() req: HttpRequest, @Param('id') id: string, @Query() query: LiveQueryDto) {
    return this.live.messages(req.principal!, id, query);
  }
  @Patch('live/:id/messages/:messageId')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanLivePublicController_moderate',
    summary: 'PATCH /live/:id/messages/:messageId',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveMessageDto)
  moderate(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Body() input: LiveModerationDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.live.moderate(req.principal!, id, messageId, input, auditActor(req)),
    );
  }
  @Post('live/:id/join')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanLivePublicController_postLiveIdJoin',
    summary: 'POST /live/:id/join',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveJoinDto)
  postLiveIdJoin(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () => this.live.join(req.principal!, id));
  }
  @Post('live/:id/check-in')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanLivePublicController_postLiveIdCheckIn',
    summary: 'POST /live/:id/check-in',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveAttendanceDto)
  postLiveIdCheckIn(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LiveAttendanceInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.live.attendance(req.principal!, id, 'check-in', input),
    );
  }
  @Post('live/:id/heartbeat')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanLivePublicController_heartbeat',
    summary: 'POST /live/:id/heartbeat',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveAttendanceDto)
  heartbeat(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LiveAttendanceInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.live.attendance(req.principal!, id, 'heartbeat', input),
    );
  }
  @Post('live/:id/leave')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanLivePublicController_leave', summary: 'POST /live/:id/leave' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveAttendanceDto)
  leave(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: LiveAttendanceInputDto) {
    return planWrite(this.idem, req, () =>
      this.live.attendance(req.principal!, id, 'leave', input),
    );
  }
  @Post('live/:id/messages')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanLivePublicController_postMessage',
    summary: 'POST /live/:id/messages',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveMessageDto)
  postMessage(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LiveMessageInputDto,
  ) {
    return planWrite(this.idem, req, () => this.live.postMessage(req.principal!, id, input.text));
  }
  @Post('companion/handoff')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLivePublicController_postCompanionHandoff',
    summary: 'DRAFT · POST /api/v1/companion/handoff',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiDataResponse(CompanionHandoffDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCompanionHandoff(@Body() _input: CompanionHandoffInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_postCompanionHandoff',
    });
  }

  @Post('companion/messages')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanLivePublicController_postCompanionMessages',
    summary: 'DRAFT · POST /api/v1/companion/messages',
    description:
      'SSE event stream: START \u2192 DELTA/CITATIONS \u2192 DONE, or ERROR. All events carry sessionId. Draft returns the standard 501 JSON envelope.',
  })
  @ApiExtension('x-implementation', 'draft')
  @HttpCode(200)
  @ApiExtraModels(CompanionEventDto)
  @ApiResponse({
    status: 200,
    description: 'Server-sent events; event payload follows CompanionEventDto.',
    content: { 'text/event-stream': { schema: { type: 'string' } } },
  })
  @ApiExtension('x-sse-payload', { $ref: getSchemaPath(CompanionEventDto) })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postCompanionMessages(@Body() _input: CompanionMessageInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_postCompanionMessages',
    });
  }

  @Get('im/usersig')
  @ApiOperation({
    operationId: 'PlanLivePublicController_getImUsersig',
    summary: 'DRAFT · GET /api/v1/im/usersig',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ImUserSigDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getImUsersig() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_getImUsersig',
    });
  }

  @Get('me/channels')
  @ApiOperation({
    operationId: 'PlanLivePublicController_getMeChannels',
    summary: 'DRAFT · GET /api/v1/me/channels',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @ApiDataResponse(ImChannelDto, { array: true })
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getMeChannels() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'live',
      operationId: 'PlanLivePublicController_getMeChannels',
    });
  }
}
