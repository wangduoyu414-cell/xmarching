import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { HttpRequest } from '../../common/http';
import { Settings } from '../../domain/site/settings';
import { Enrollments } from '../../domain/enrollments/enrollments';
import {
  AdminEnrollmentDto,
  AdminEnrollmentQueryDto,
  AdminEnrollmentSummaryDto,
  EnrollmentAdminPatchDto,
  EnrollmentRefundDto,
  EnrollmentTransitionDto,
} from '../../domain/enrollments/enrollment.dto';
@ApiTags('Activity sign-up administration')
@AdminAudience()
@TransactionalAudit()
@Controller('api/admin/v1/enrollments')
export class AdminEnrollmentsController {
  constructor(
    private readonly enrollments: Enrollments,
    private readonly settings: Settings,
  ) {}
  @Get()
  @RequirePermissions('registration:read')
  @ApiDataResponse(AdminEnrollmentSummaryDto, { page: true })
  async list(@Query() q: AdminEnrollmentQueryDto, @Req() req: HttpRequest) {
    return this.enrollments.list(q, await this.settings.language(req));
  }
  @Get(':id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('registration:read')
  @ApiDataResponse(AdminEnrollmentDto)
  async detail(@Param('id') id: string, @Req() req: HttpRequest) {
    return this.enrollments.detail(
      id,
      await this.settings.language(req),
      undefined,
      req.principal!.permissions.includes('registration:process'),
    );
  }
  @Post(':id/refund')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @RequirePermissions('registration:process')
  @ApiDataResponse(AdminEnrollmentDto)
  async refund(
    @Param('id') id: string,
    @Body() input: EnrollmentRefundDto,
    @Req() req: HttpRequest,
  ) {
    return this.enrollments.recordRefund(
      id,
      input,
      req.principal!,
      auditActor(req),
      await this.settings.language(req),
    );
  }
  @Patch(':id')
  @Header('Cache-Control', 'no-store')
  @RequirePermissions('registration:process')
  @ApiDataResponse(AdminEnrollmentDto)
  async patch(
    @Param('id') id: string,
    @Body() input: EnrollmentAdminPatchDto,
    @Req() req: HttpRequest,
  ) {
    return this.enrollments.patch(
      id,
      input.adminRemark,
      auditActor(req),
      await this.settings.language(req),
    );
  }
  @Post(':id/transition')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  @RequirePermissions('registration:process')
  @ApiDataResponse(AdminEnrollmentDto)
  async transition(
    @Param('id') id: string,
    @Body() input: EnrollmentTransitionDto,
    @Req() req: HttpRequest,
  ) {
    return this.enrollments.transition(
      id,
      input,
      { type: 'ADMIN', id: req.principal!.id, audit: auditActor(req) },
      await this.settings.language(req),
    );
  }
}
