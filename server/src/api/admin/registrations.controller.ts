import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, Length } from 'class-validator';
import { Response } from 'express';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { Audit, auditActor, TransactionalAudit } from '../../common/audit';
import { ApiXlsxResponse, sendWorkbook } from '../../common/exports';
import { HttpRequest } from '../../common/http';
import { SiteQuery } from '../public/site.controller';
import { Settings } from '../../domain/site/settings';
import { Registrations } from '../../domain/registrations/registrations';
import { RegistrationTransitions } from '../../domain/registrations/transitions';
import { RegistrationReports } from '../../domain/registrations/reports';
import {
  AdminRegistrationDto,
  RegistrationAdminPatchDto,
  RegistrationQueryDto,
  RegistrationStatsDto,
  RegistrationTransitionDto,
} from '../../domain/registrations/registration.dto';
class RegistrationStatsQueryDto extends SiteQuery {
  @ApiPropertyOptional() @IsOptional() @IsString() @Length(26, 26) eventId?: string;
}
@ApiTags('Registration administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/registrations')
export class AdminRegistrationsController {
  constructor(
    private readonly registrations: Registrations,
    private readonly transitions: RegistrationTransitions,
    private readonly reports: RegistrationReports,
    private readonly settings: Settings,
    private readonly audit: Audit,
  ) {}
  @Get()
  @RequirePermissions('registration:read')
  @ApiDataResponse(AdminRegistrationDto, { page: true })
  async list(@Query() q: RegistrationQueryDto, @Req() req: HttpRequest) {
    return this.registrations.list(q, await this.settings.language(req));
  }
  @Get('stats')
  @RequirePermissions('registration:read')
  @ApiDataResponse(RegistrationStatsDto)
  async stats(@Query() q: RegistrationStatsQueryDto, @Req() req: HttpRequest) {
    return this.reports.stats(q.eventId, await this.settings.language(req));
  }
  @Get('export')
  @RequirePermissions('registration:export')
  @ApiXlsxResponse()
  async export(@Query() q: RegistrationQueryDto, @Req() req: HttpRequest, @Res() res: Response) {
    const result = await this.reports.export(q, req.query.lang === 'en' ? 'en' : 'zh-CN');
    await this.audit.write({
      ...auditActor(req),
      action: 'registration.export',
      resourceType: 'registrations',
      after: { count: result.count, filter: q },
    });
    sendWorkbook(res, 'registrations', result.buffer);
  }
  @Get(':id')
  @RequirePermissions('registration:read')
  @ApiDataResponse(AdminRegistrationDto)
  async detail(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.registrations.detail(id, await this.settings.language(req));
  }
  @Patch(':id')
  @RequirePermissions('registration:process')
  @ApiDataResponse(AdminRegistrationDto)
  async patch(
    @Param('id') id: string,
    @Body() input: RegistrationAdminPatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.transitions.patch(id, input, auditActor(req), await this.settings.language(req));
  }
  @Post(':id/transition')
  @HttpCode(200)
  @RequirePermissions('registration:process')
  @ApiDataResponse(AdminRegistrationDto)
  async transition(
    @Param('id') id: string,
    @Body() input: RegistrationTransitionDto,
    @Req() req: HttpRequest,
  ) {
    return this.transitions.transition(
      id,
      input,
      { type: 'ADMIN', id: req.principal!.id, audit: auditActor(req) },
      await this.settings.language(req),
    );
  }
}
