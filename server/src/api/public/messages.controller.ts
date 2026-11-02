import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { Public, RequireConsents } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { PublicContentQueryDto } from '../../domain/content/shared.dto';
import { Settings } from '../../domain/site/settings';
import { Messages } from '../../domain/messages/messages';
import { Newsletter } from '../../domain/messages/newsletter';
import { MessageInputDto, MessageViewDto } from '../../domain/messages/message.dto';
import {
  NewsletterInputDto,
  NewsletterTokenDto,
  NewsletterPendingDto,
  NewsletterActiveDto,
  NewsletterUnsubscribedDto,
} from '../../domain/messages/newsletter.dto';
@ApiTags('Messages and newsletter')
@Controller('api/v1')
export class MessagesController {
  constructor(
    private readonly messages: Messages,
    private readonly newsletter: Newsletter,
    private readonly settings: Settings,
    private readonly idem: Idempotency,
  ) {}
  @Post('messages')
  @RequireConsents()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4' })
  @ApiDataResponse(MessageViewDto, { status: 201 })
  async create(@Body() input: MessageInputDto, @Req() req: HttpRequest) {
    const lang = await this.settings.language(req);
    return (
      await this.idem.execute(
        'message:' + req.principal!.id,
        req.get('idempotency-key') ?? '',
        input,
        async () => ({ httpStatus: 201, body: await this.messages.create(input, req, lang) }),
      )
    ).body;
  }
  @Get('messages/:id')
  @ApiDataResponse(MessageViewDto)
  detail(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.messages.detail(id, req.principal!.id);
  }
  @Get('me/messages')
  @ApiDataResponse(MessageViewDto, { page: true })
  list(@Query() q: PublicContentQueryDto, @Req() req: HttpRequest) {
    return this.messages.list(q, req.principal!.id);
  }
  @Public()
  @Post('newsletter/subscriptions')
  @HttpCode(200)
  @ApiDataResponse(NewsletterPendingDto)
  subscribe(@Body() input: NewsletterInputDto, @Req() req: HttpRequest) {
    return this.newsletter.subscribe(input, req);
  }
  @Public()
  @Post('newsletter/confirm')
  @HttpCode(200)
  @ApiDataResponse(NewsletterActiveDto)
  confirm(@Body() input: NewsletterTokenDto) {
    return this.newsletter.confirm(input.token);
  }
  @Public()
  @Post('newsletter/unsubscribe')
  @HttpCode(200)
  @ApiDataResponse(NewsletterUnsubscribedDto)
  unsubscribe(@Body() input: NewsletterTokenDto) {
    return this.newsletter.unsubscribe(input.token);
  }
}
