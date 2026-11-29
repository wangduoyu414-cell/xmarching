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
import { Im } from '../../domain/ecosystem/im';
import { ImChannelDto } from '../../domain/ecosystem/live.dto';
import { ScopeAssigneeDto } from '../../domain/ecosystem/identity.dto';

import {
  ImChannelInputDto,
  ImChannelPatchDto,
  ImQueryDto,
  ImMessageDto,
  ImMessageDecisionDto,
  ImAccessLogDto,
} from '../../domain/ecosystem/im.dto';

@ApiTags('Plan · im · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanImAdminController {
  constructor(
    private readonly im: Im,
    private readonly idem: Idempotency,
  ) {}
  @Get('im-channels')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_im:read')
  @ApiOperation({ operationId: 'PlanImAdminController_channels', summary: 'GET /im-channels' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto, { page: true })
  channels(@Req() req: HttpRequest, @Query() query: ImQueryDto) {
    return this.im.channels(req.principal!, query);
  }
  @Get('im-channels/:id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_im:read')
  @ApiOperation({ operationId: 'PlanImAdminController_channel', summary: 'GET /im-channels/:id' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto)
  channel(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.im.channels(req.principal!, new ImQueryDto(), id);
  }
  @Post('im-channels')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_im:write')
  @ApiOperation({
    operationId: 'PlanImAdminController_createChannel',
    summary: 'POST /im-channels',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto)
  createChannel(@Req() req: HttpRequest, @Body() input: ImChannelInputDto) {
    return planWrite(this.idem, req, () =>
      this.im.saveChannel(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('im-channels/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_im:write')
  @ApiOperation({
    operationId: 'PlanImAdminController_patchChannel',
    summary: 'PATCH /im-channels/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto)
  patchChannel(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ImChannelPatchDto) {
    return planWrite(this.idem, req, () =>
      this.im.saveChannel(req.principal!, input, auditActor(req), id),
    );
  }
  @Get('im-spaces')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_im:read')
  @ApiOperation({ operationId: 'PlanImAdminController_spaces', summary: 'GET /im-spaces' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ScopeAssigneeDto, { page: true })
  spaces(@Req() req: HttpRequest, @Query() query: ImQueryDto) {
    return this.im.spaces(req.principal!, query);
  }
  @Get('im-moderation')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_moderation:read')
  @ApiOperation({ operationId: 'PlanImAdminController_moderation', summary: 'GET /im-moderation' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImMessageDto, { page: true })
  moderation(@Req() req: HttpRequest, @Query() query: ImQueryDto) {
    return this.im.moderation(req.principal!, query);
  }
  @Patch('im-moderation/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @RequirePermissions('ecosystem_moderation:write')
  @ApiOperation({
    operationId: 'PlanImAdminController_review',
    summary: 'PATCH /im-moderation/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImMessageDto)
  review(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ImMessageDecisionDto) {
    return planWrite(this.idem, req, () =>
      this.im.review(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('im-access-logs')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('ecosystem_im:read')
  @ApiOperation({ operationId: 'PlanImAdminController_accessLogs', summary: 'GET /im-access-logs' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImAccessLogDto, { page: true })
  accessLogs(@Req() req: HttpRequest, @Query() query: ImQueryDto) {
    return this.im.accessLogs(req.principal!, query);
  }
}
