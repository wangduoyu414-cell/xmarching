import { Body, Controller, Get, HttpCode, Param, Post, Put, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { RequireConsents } from '../../common/security';
import { ApiDataResponse, ApiEmptyResponse } from '../../common/openapi';
import { EventScheduleChanges } from '../../domain/events/schedule-changes';
import { RegistrationScheduleChangeDto } from '../../domain/events/schedule-changes.dto';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { Registrations } from '../../domain/registrations/registrations';
import { RegistrationQuotes } from '../../domain/registrations/quotes';
import { RegistrationTransitions } from '../../domain/registrations/transitions';
import { RegistrationDocuments } from '../../domain/registrations/registration-documents';
import { FileUrlDto } from '../../domain/files/dto';
import {
  MyRegistrationQueryDto,
  RegistrationCancelDto,
  RegistrationInputDto,
  RegistrationQuoteDto,
  RegistrationQuoteInputDto,
  RegistrationUpdateDto,
  RegistrationViewDto,
} from '../../domain/registrations/registration.dto';
@ApiTags('Registrations')
@Controller('api/v1')
export class RegistrationsController {
  constructor(
    private readonly registrations: Registrations,
    private readonly quotes: RegistrationQuotes,
    private readonly transitions: RegistrationTransitions,
    private readonly settings: Settings,
    private readonly idem: Idempotency,
    private readonly documents: RegistrationDocuments,
    private readonly changes: EventScheduleChanges,
  ) {}

  @Get('registrations/:no/schedule-changes')
  @ApiDataResponse(RegistrationScheduleChangeDto, { array: true })
  async scheduleChanges(@Param('no') no: string, @Req() req: HttpRequest) {
    return this.changes.mine(no, req.principal!.id, await this.settings.language(req));
  }

  @Post('registrations/:no/schedule-changes/:id/acknowledge')
  @RequireConsents()
  @HttpCode(204)
  @ApiEmptyResponse()
  acknowledgeSchedule(@Param('no') no: string, @Param('id') id: string, @Req() req: HttpRequest) {
    return this.changes.acknowledge(no, id, req.principal!);
  }
  @Get('registrations/:no/documents/:id/url')
  @ApiDataResponse(FileUrlDto)
  documentUrl(@Param('no') no: string, @Param('id') id: string, @Req() req: HttpRequest) {
    return this.documents.url(no, id, req.principal!.id);
  }
  @Post('registrations/quote')
  @HttpCode(200)
  @ApiDataResponse(RegistrationQuoteDto)
  quote(@Body() input: RegistrationQuoteInputDto, @Req() req: HttpRequest) {
    return this.quotes.quote(input, req.principal!.id);
  }
  @Post('registrations')
  @RequireConsents()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4' })
  @ApiDataResponse(RegistrationViewDto, { status: 201 })
  async create(@Body() input: RegistrationInputDto, @Req() req: HttpRequest) {
    const lang = await this.settings.language(req);
    return (
      await this.idem.execute(
        'registration:' + req.principal!.id,
        req.get('idempotency-key') ?? '',
        input,
        async () => ({ httpStatus: 201, body: await this.registrations.save(input, req, lang) }),
      )
    ).body;
  }
  @Get('registrations/:no')
  @ApiDataResponse(RegistrationViewDto)
  async detail(@Param('no') no: string, @Req() req: HttpRequest) {
    return this.registrations.detail(no, await this.settings.language(req), req.principal!.id);
  }
  @Put('registrations/:no')
  @RequireConsents()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4' })
  @ApiDataResponse(RegistrationViewDto)
  async update(
    @Param('no') no: string,
    @Body() input: RegistrationUpdateDto,
    @Req() req: HttpRequest,
  ) {
    const lang = await this.settings.language(req);
    return (
      await this.idem.execute(
        'registration:update:' + req.principal!.id + ':' + no,
        req.get('idempotency-key') ?? '',
        input,
        async () => ({
          httpStatus: 200,
          body: await this.registrations.save(input, req, lang, no),
        }),
      )
    ).body;
  }
  @Post('registrations/:no/cancel')
  @HttpCode(200)
  @ApiDataResponse(RegistrationViewDto)
  async cancel(
    @Param('no') no: string,
    @Body() input: RegistrationCancelDto,
    @Req() req: HttpRequest,
  ) {
    return this.transitions.cancel(no, req, input.reason, await this.settings.language(req));
  }
  @Get('me/registrations')
  @ApiDataResponse(RegistrationViewDto, { page: true })
  async list(@Query() q: MyRegistrationQueryDto, @Req() req: HttpRequest) {
    return this.registrations.list(q, await this.settings.language(req), req.principal!.id);
  }
}
