import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Response } from 'express';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { Audit, auditActor, TransactionalAudit } from '../../common/audit';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { HttpRequest } from '../../common/http';
import { Messages } from '../../domain/messages/messages';
import { Newsletter } from '../../domain/messages/newsletter';
import {
  AdminMessageDto,
  MessageQueryDto,
  MessageReplyDto,
} from '../../domain/messages/message.dto';
import { SubscriberDto, SubscriberQueryDto } from '../../domain/messages/newsletter.dto';
@ApiTags('Message administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/messages')
export class AdminMessagesController {
  constructor(private readonly messages: Messages) {}
  @Get()
  @RequirePermissions('message:read')
  @ApiDataResponse(AdminMessageDto, { page: true })
  list(@Query() q: MessageQueryDto) {
    return this.messages.list(q);
  }
  @Get(':id')
  @RequirePermissions('message:read')
  @ApiDataResponse(AdminMessageDto)
  detail(@Param('id') id: string) {
    return this.messages.detail(id);
  }
  @Post(':id/reply')
  @HttpCode(200)
  @RequirePermissions('message:reply')
  @ApiDataResponse(AdminMessageDto)
  reply(@Param('id') id: string, @Body() input: MessageReplyDto, @Req() req: HttpRequest) {
    return this.messages.process(id, input.reply, auditActor(req));
  }
  @Post(':id/close')
  @HttpCode(200)
  @RequirePermissions('message:reply')
  @ApiDataResponse(AdminMessageDto)
  close(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.messages.process(id, undefined, auditActor(req));
  }
}
@ApiTags('Newsletter administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/newsletter-subscribers')
export class AdminNewsletterController {
  constructor(
    private readonly newsletter: Newsletter,
    private readonly audit: Audit,
  ) {}
  @Get()
  @RequirePermissions('newsletter:read')
  @ApiDataResponse(SubscriberDto, { page: true })
  list(@Query() q: SubscriberQueryDto) {
    return this.newsletter.list(q);
  }
  @Get('export')
  @RequirePermissions('newsletter:export')
  @ApiXlsxResponse()
  async export(@Query() q: SubscriberQueryDto, @Req() req: HttpRequest, @Res() res: Response) {
    const result = await this.newsletter.export(q, q.lang === 'en' ? 'en' : 'zh-CN');
    await this.audit.write({
      ...auditActor(req),
      action: 'newsletter.export',
      resourceType: 'newsletter_subscribers',
      after: { count: result.count, filter: q },
    });
    sendWorkbook(res, 'newsletter', result.buffer);
  }
}
