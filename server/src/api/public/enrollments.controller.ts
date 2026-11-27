import { Body, Controller, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { RequireConsents } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { HttpRequest } from '../../common/http';
import { Idempotency } from '../../common/redis-tools';
import { Settings } from '../../domain/site/settings';
import { Enrollments } from '../../domain/enrollments/enrollments';
import {
  EnrollmentCancelDto,
  EnrollmentInputDto,
  EnrollmentViewDto,
  MyEnrollmentQueryDto,
} from '../../domain/enrollments/enrollment.dto';
@ApiTags('Activity sign-ups')
@Controller('api/v1')
export class EnrollmentsController {
  constructor(
    private readonly enrollments: Enrollments,
    private readonly settings: Settings,
    private readonly idem: Idempotency,
  ) {}
  @Post('enrollments')
  @RequireConsents()
  @ApiHeader({ name: 'Idempotency-Key', required: true, description: 'UUID v4' })
  @ApiDataResponse(EnrollmentViewDto, { status: 201 })
  async create(@Body() input: EnrollmentInputDto, @Req() req: HttpRequest) {
    const lang = await this.settings.language(req);
    return (
      await this.idem.execute(
        'enrollment:' + req.principal!.id,
        req.get('idempotency-key') ?? '',
        input,
        async () => ({ httpStatus: 201, body: await this.enrollments.create(input, req, lang) }),
      )
    ).body;
  }
  @Get('me/enrollments')
  @ApiDataResponse(EnrollmentViewDto, { page: true })
  async list(@Query() q: MyEnrollmentQueryDto, @Req() req: HttpRequest) {
    return this.enrollments.list(q, await this.settings.language(req), req.principal!.id);
  }
  @Get('enrollments/:no')
  @ApiDataResponse(EnrollmentViewDto)
  async detail(@Param('no') no: string, @Req() req: HttpRequest) {
    return this.enrollments.detail(no, await this.settings.language(req), req.principal!.id);
  }
  @Post('enrollments/:no/cancel')
  @HttpCode(200)
  @ApiDataResponse(EnrollmentViewDto)
  async cancel(
    @Param('no') no: string,
    @Body() input: EnrollmentCancelDto,
    @Req() req: HttpRequest,
  ) {
    return this.enrollments.cancelMine(no, req, input.reason, await this.settings.language(req));
  }
}
