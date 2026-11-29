import { IdentityAdministration } from '../../domain/ecosystem/identity-administration';
import { ScopeAssigneeDto } from '../../domain/ecosystem/identity.dto';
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
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { ApiDataResponse } from '../../common/openapi';

import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { Live } from '../../domain/ecosystem/live';
import { PlanListQueryDto, PlanVersionDto } from '../../domain/ecosystem/shared.dto';
import {
  LiveSessionInputDto,
  LiveSessionPatchDto,
  LiveSessionDto,
  LiveAttendanceDto,
  LiveQueryDto,
  LiveMicInputDto,
  LiveMessageDto,
  LiveModerationDto,
  LivePresentationInputDto,
} from '../../domain/ecosystem/live.dto';

@ApiTags('Plan · live · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanLiveAdminController {
  constructor(
    private readonly identities: IdentityAdministration,
    private readonly live: Live,
    private readonly idem: Idempotency,
  ) {}
  @Get('live-assignees')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_live:read')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_assignees',
    summary: 'Active account display names for live assignments',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ScopeAssigneeDto, { page: true })
  assignees(@Query() query: PlanListQueryDto) {
    return this.identities.assignees(query);
  }
  @Get('live-sessions')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_live:read')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_getLiveSessions',
    summary: 'GET /live-sessions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto, { page: true })
  getLiveSessions(@Req() req: HttpRequest, @Query() query: LiveQueryDto) {
    return this.live.list(req.principal!, query);
  }
  @Post('live-sessions')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_live:write')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_postLiveSessions',
    summary: 'POST /live-sessions',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  postLiveSessions(@Req() req: HttpRequest, @Body() input: LiveSessionInputDto) {
    return planWrite(this.idem, req, () => this.live.save(req.principal!, input, auditActor(req)));
  }
  @Get('live-sessions/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_live:read')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_getLiveSessionsId',
    summary: 'GET /live-sessions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  getLiveSessionsId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.live.list(req.principal!, new LiveQueryDto(), id);
  }
  @Patch('live-sessions/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_live:write')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_patchLiveSessionsId',
    summary: 'PATCH /live-sessions/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  patchLiveSessionsId(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: LiveSessionPatchDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.live.save(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('live-sessions/:id/start')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_live:write')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_startLive',
    summary: 'POST /live-sessions/:id/start',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  startLive(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanVersionDto) {
    return planWrite(this.idem, req, () =>
      this.live.transition(req.principal!, id, 'start', input, auditActor(req)),
    );
  }
  @Post('live-sessions/:id/end')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_live:write')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_endLive',
    summary: 'POST /live-sessions/:id/end',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  endLive(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanVersionDto) {
    return planWrite(this.idem, req, () =>
      this.live.transition(req.principal!, id, 'end', input, auditActor(req)),
    );
  }
  @Post('live-sessions/:id/cancel')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_live:write')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_cancelLive',
    summary: 'POST /live-sessions/:id/cancel',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveSessionDto)
  cancelLive(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanVersionDto) {
    return planWrite(this.idem, req, () =>
      this.live.transition(req.principal!, id, 'cancel', input, auditActor(req)),
    );
  }
  @Get('live-sessions/:id/attendance')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_live:read')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_attendance',
    summary: 'GET /live-sessions/:id/attendance',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveAttendanceDto, { page: true })
  attendance(@Req() req: HttpRequest, @Param('id') id: string, @Query() query: LiveQueryDto) {
    return this.live.attendanceList(req.principal!, id, query);
  }
  @Post('live-sessions/:id/mic')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_live:write')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_mic',
    summary: 'POST /live-sessions/:id/mic',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveAttendanceDto)
  mic(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: LiveMicInputDto) {
    return planWrite(this.idem, req, () =>
      this.live.mic(req.principal!, id, input, auditActor(req)),
    );
  }
  @Patch('live-sessions/:id/presentation')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @RequirePermissions('ecosystem_live:write')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_presentation',
    summary: 'PATCH /live-sessions/:id/presentation',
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
  @Get('live-sessions/:id/messages')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_live:read')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_messages',
    summary: 'GET /live-sessions/:id/messages',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(LiveMessageDto, { page: true })
  messages(@Req() req: HttpRequest, @Param('id') id: string, @Query() query: LiveQueryDto) {
    return this.live.messages(req.principal!, id, query);
  }
  @Patch('live-sessions/:id/messages/:messageId')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_live:write')
  @ApiOperation({
    operationId: 'PlanLiveAdminController_moderate',
    summary: 'PATCH /live-sessions/:id/messages/:messageId',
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
}
