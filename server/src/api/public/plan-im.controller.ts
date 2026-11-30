import { ImReadInputDto, ImReadDto, ImUnreadDto } from '../../domain/ecosystem/im-read.dto';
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
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import { ApiCloudMedia, sendCloudMedia } from '../../common/cloud-media';
import { ApiTags, ApiOperation, ApiExtension, ApiHeader } from '@nestjs/swagger';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { Public, ProviderCallback } from '../../common/security';
import { Im } from '../../domain/ecosystem/im';
import { ImChannelDto } from '../../domain/ecosystem/live.dto';

import { PlanVersionDto, PlanOkDto } from '../../domain/ecosystem/shared.dto';
import {
  ImChannelInputDto,
  ImChannelPatchDto,
  ImGroupInputDto,
  ImQueryDto,
  ImMessageInputDto,
  ImConversationInputDto,
  ImConversationPatchDto,
  ImConversationDto,
  ImMessageDto,
  ImFileDto,
  ImGuardianContactDto,
  ImCallbackDto,
  ImCallbackResultDto,
} from '../../domain/ecosystem/im.dto';

@ApiTags('Plan · im · public')
@Controller('/api/v1')
export class PlanImPublicController {
  constructor(
    private readonly im: Im,
    private readonly idem: Idempotency,
  ) {}
  @Get('im/unread-count')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanImPublicController_unread', summary: 'GET /im/unread-count' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImUnreadDto)
  unread(@Req() req: HttpRequest) {
    return this.im.unread(req.principal!);
  }
  @Post('im/read')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanImPublicController_markRead', summary: 'POST /im/read' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImReadDto)
  markRead(@Req() req: HttpRequest, @Body() input: ImReadInputDto) {
    return planWrite(this.idem, req, () => this.im.markRead(req.principal!, input));
  }
  @Get('im/channels')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanImPublicController_channels', summary: 'GET /im/channels' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto, { page: true })
  channels(@Req() req: HttpRequest, @Query() query: ImQueryDto) {
    return this.im.channels(req.principal!, query);
  }
  @Get('im/channels/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanImPublicController_channel', summary: 'GET /im/channels/:id' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto)
  channel(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.im.channels(req.principal!, new ImQueryDto(), id);
  }
  @Post('im/channels')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanImPublicController_createChannel',
    summary: 'POST /im/channels',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto)
  createChannel(@Req() req: HttpRequest, @Body() input: ImChannelInputDto) {
    return planWrite(this.idem, req, () =>
      this.im.saveChannel(req.principal!, input, auditActor(req)),
    );
  }
  @Patch('im/channels/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({
    operationId: 'PlanImPublicController_patchChannel',
    summary: 'PATCH /im/channels/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto)
  patchChannel(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: ImChannelPatchDto) {
    return planWrite(this.idem, req, () =>
      this.im.saveChannel(req.principal!, input, auditActor(req), id),
    );
  }
  @Post('im/groups')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanImPublicController_group', summary: 'POST /im/groups' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImChannelDto)
  group(@Req() req: HttpRequest, @Body() input: ImGroupInputDto) {
    return planWrite(this.idem, req, () => this.im.group(req.principal!, input, auditActor(req)));
  }
  @Get('im/conversations')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanImPublicController_conversations',
    summary: 'GET /im/conversations',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImConversationDto, { page: true })
  conversations(@Req() req: HttpRequest, @Query() query: ImQueryDto) {
    return this.im.conversations(req.principal!, query);
  }
  @Post('im/conversations')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanImPublicController_openConversation',
    summary: 'POST /im/conversations',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImConversationDto)
  openConversation(@Req() req: HttpRequest, @Body() input: ImConversationInputDto) {
    return planWrite(this.idem, req, () => this.im.openConversation(req.principal!, input));
  }
  @Patch('im/conversations/:id')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanImPublicController_decideConversation',
    summary: 'PATCH /im/conversations/:id',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImConversationDto)
  decideConversation(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ImConversationPatchDto,
  ) {
    return planWrite(this.idem, req, () => this.im.decideConversation(req.principal!, id, input));
  }
  @Get('im/messages')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanImPublicController_messages', summary: 'GET /im/messages' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImMessageDto, { page: true })
  messages(@Req() req: HttpRequest, @Query() query: ImQueryDto) {
    return this.im.messages(req.principal!, query);
  }
  @Post('im/messages')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({ operationId: 'PlanImPublicController_send', summary: 'POST /im/messages' })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImMessageDto)
  send(@Req() req: HttpRequest, @Body() input: ImMessageInputDto) {
    return planWrite(this.idem, req, () => this.im.send(req.principal!, input));
  }
  @Get('im/messages/:id/file')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanImPublicController_file',
    summary: 'GET /im/messages/:id/file',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImFileDto)
  file(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.im.file(req.principal!, id);
  }
  @Get('im/messages/:id/preview')
  @ApiOperation({
    operationId: 'PlanImPublicController_preview',
    summary: 'Authenticated short-lived watermarked derivative; original file is never returned',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiCloudMedia()
  async preview(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Query('token') token: string,
    @Res() res: Response,
  ) {
    const media = await this.im.preview(req.principal!, id, token, req.headers.range);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; frame-ancestors 'self'");
    sendCloudMedia(res, media);
  }
  @Post('im/messages/:id/recall')
  @Header('Cache-Control', 'no-store')
  @PlanMutation()
  @HttpCode(200)
  @ApiOperation({
    operationId: 'PlanImPublicController_recall',
    summary: 'POST /im/messages/:id/recall',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(PlanOkDto)
  recall(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: PlanVersionDto) {
    return planWrite(this.idem, req, () => this.im.recall(req.principal!, id, input.version));
  }
  @Get('guardians/:id/im-contacts')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    operationId: 'PlanImPublicController_guardianContacts',
    summary: 'GET /guardians/:id/im-contacts',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImGuardianContactDto, { array: true })
  guardianContacts(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.im.guardianContacts(req.principal!, id);
  }
  @Post('im/callback/before-send')
  @Public()
  @ProviderCallback()
  @HttpCode(200)
  @ApiHeader({
    name: 'X-Im-Timestamp',
    required: true,
    description: 'Unix milliseconds; MOCK bridge accepts a five-minute window.',
  })
  @ApiHeader({
    name: 'X-Im-Signature',
    required: true,
    description:
      'MOCK HMAC-SHA256 of timestamp:messageId:payloadHash, using dedicated IM_CALLBACK_SECRET. Real vendor protocol belongs to its adapter.',
  })
  @ApiOperation({
    operationId: 'PlanImPublicController_beforeSend',
    summary: 'Verify and recheck a stored outbound message before provider delivery',
  })
  @ApiExtension('x-implementation', 'implemented')
  @ApiDataResponse(ImCallbackResultDto)
  beforeSend(@Req() req: HttpRequest, @Body() input: ImCallbackDto) {
    return this.im.callback(
      input,
      req.get('X-Im-Timestamp') ?? '',
      req.get('X-Im-Signature') ?? '',
    );
  }
}
