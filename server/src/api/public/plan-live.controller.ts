import { LiveSummaryDto } from '../../domain/ecosystem/live-summary';
import { Companion } from '../../domain/ecosystem/companion';
import { Response } from 'express';
import { Res } from '@nestjs/common';
import { streamCompanion } from './companion-stream';
import { ImQueryDto } from '../../domain/ecosystem/im.dto';
import { Im } from '../../domain/ecosystem/im';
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
import { ClassroomTraffic } from '../../common/security';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { ApiDataResponse } from '../../common/openapi';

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
  LiveJoinQueryDto,
  LiveAttendanceInputDto,
  LiveAttendanceDto,
  LiveQueryDto,
  LiveListQueryDto,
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
    private readonly im: Im,
    private readonly companion: Companion,
    private readonly live: Live,
    private readonly idem: Idempotency,
  ) {}
  @Get('live')
  @ClassroomTraffic()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanLivePublicController_getLive', summary: 'GET /live' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto, { page: true })
  getLive(@Req() req: HttpRequest, @Query() query: LiveListQueryDto) {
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
  @ClassroomTraffic()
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
  @ClassroomTraffic()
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
  @ClassroomTraffic()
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
  @ClassroomTraffic()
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
  @Get('live/:id/summary')
  @ClassroomTraffic()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanLivePublicController_summary' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSummaryDto)
  summary(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.live.summary(req.principal!, id);
  }
  @Get('live/:id/attendance')
  @ClassroomTraffic()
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
  @ClassroomTraffic()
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
  @ClassroomTraffic()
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
  @ClassroomTraffic()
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
  @ClassroomTraffic()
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
  @ClassroomTraffic()
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanLivePublicController_postLiveIdJoin',
    summary: 'POST /live/:id/join',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveJoinDto)
  postLiveIdJoin(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query() query: LiveJoinQueryDto,
  ) {
    return planWrite(this.idem, req, () => this.live.join(req.principal!, id, query.mode));
  }
  @Post('live/:id/check-in')
  @ClassroomTraffic()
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
  @ClassroomTraffic()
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
  @ClassroomTraffic()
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
  @ClassroomTraffic('message')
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
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanLivePublicController_postCompanionHandoff',
    summary: 'Share the selected session with an eligible teacher',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(CompanionHandoffDto)
  postCompanionHandoff(@Req() req: HttpRequest, @Body() input: CompanionHandoffInputDto) {
    return planWrite(this.idem, req, () =>
      this.companion.handoff(req.principal!, input, auditActor(req)),
    );
  }
  @Post('companion/messages')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanLivePublicController_postCompanionMessages',
    summary: 'Course-grounded AI reply over SSE; MOCK by default',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiExtraModels(CompanionEventDto)
  @ApiResponse({
    status: 200,
    description:
      'START, DELTA, CITATIONS, optional HANDOFF, DONE. Errors before streaming use JSON.',
    content: { 'text/event-stream': { schema: { type: 'string' } } },
  })
  @ApiExtension('x-sse-payload', { $ref: getSchemaPath(CompanionEventDto) })
  async postCompanionMessages(
    @Req() req: HttpRequest,
    @Body() input: CompanionMessageInputDto,
    @Res() res: Response,
  ) {
    const turn = await planWrite(this.idem, req, () =>
      this.companion.answer(req.principal!, input, req.get('Idempotency-Key')!),
    );
    streamCompanion(res, await this.companion.replay(req.principal!, turn.sessionId, turn.id));
  }

  @Get('im/usersig')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanLivePublicController_getImUsersig',
    summary: 'Get short-lived IM account credentials',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImUserSigDto)
  getImUsersig(@Req() req: HttpRequest) {
    return this.im.credentials(req.principal!);
  }
  @Get('me/channels')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanLivePublicController_getMeChannels',
    summary: 'Current channels and posting capabilities',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto, { array: true })
  getMeChannels(@Req() req: HttpRequest) {
    return this.im.channels(req.principal!, new ImQueryDto(), undefined, true);
  }
}
