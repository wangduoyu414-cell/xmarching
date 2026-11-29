import { Inquiries } from '../../domain/ecosystem/inquiries';
import { HttpRequest } from '../../common/http';
import { auditActor, TransactionalAudit } from '../../common/audit';
import { Idempotency } from '../../common/redis-tools';
import { FileUrlDto } from '../../domain/files/dto';
import { PlanMutation, planWrite } from '../../common/plan-mutation';
import {
  Controller,
  Body,
  Query,
  Get,
  Post,
  Put,
  HttpCode,
  Req,
  Param,
  Header,
  Patch,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiExtension, ApiParam, ApiResponse } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
import { ErrorResponseDto } from '../../common/response.dto';
import { BizException } from '../../common/errors/biz.exception';
import {
  ResultsInquiryDto,
  InquiryQueryDto,
  InquiryActionDto,
  InquiryPublicationDto,
  ResultsSettingsDto,
  ResultsSettingsInputDto,
  InquiryAnswerInputDto,
  ContentPackInputDto,
  ContentPackDto,
} from '../../domain/ecosystem/season.dto';
import { PlanVersionDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · season · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanSeasonAdminController {
  constructor(
    private readonly inquiries: Inquiries,
    private readonly idem: Idempotency,
  ) {}
  @Get('inquiries')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonAdminController_getInquiries' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:read')
  @ApiDataResponse(ResultsInquiryDto, { page: true })
  getInquiries(@Req() req: HttpRequest, @Query() q: InquiryQueryDto) {
    return this.inquiries.list(req.principal!, q);
  }
  @Get('inquiries/:id')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonAdminController_getInquiriesId' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:read')
  @ApiDataResponse(ResultsInquiryDto)
  getInquiriesId(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.inquiries.get(req.principal!, id);
  }
  @Get('inquiries/:id/files/:fileId')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonAdminController_file' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:read')
  @ApiDataResponse(FileUrlDto)
  file(@Req() req: HttpRequest, @Param('id') id: string, @Param('fileId') fileId: string) {
    return this.inquiries.file(req.principal!, id, fileId);
  }
  @Post('inquiries/:id/action')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_action' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write')
  @ApiDataResponse(ResultsInquiryDto)
  action(@Req() req: HttpRequest, @Param('id') id: string, @Body() input: InquiryActionDto) {
    return planWrite(this.idem, req, () =>
      this.inquiries.action(req.principal!, id, input, auditActor(req)),
    );
  }
  @Get('events/:id/results-settings')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonAdminController_getSettings' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:read')
  @ApiDataResponse(ResultsSettingsDto)
  getSettings(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.inquiries.settings(req.principal!, id);
  }
  @Patch('inquiries/:id/publication')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_publication' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write')
  @ApiDataResponse(ResultsInquiryDto)
  publication(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: InquiryPublicationDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.inquiries.publication(req.principal!, id, input, auditActor(req)),
    );
  }
  @Patch('events/:id/results-settings')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_updateSettings' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write')
  @ApiDataResponse(ResultsSettingsDto)
  updateSettings(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ResultsSettingsInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.inquiries.settings(req.principal!, id, input, auditActor(req)),
    );
  }

  @Get('events/:id/content-pack')
  @ApiOperation({
    operationId: 'PlanSeasonAdminController_getEventsIdContentPack',
    summary: 'DRAFT · GET /api/admin/v1/events/{id}/content-pack',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_season:read')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ContentPackDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  getEventsIdContentPack() {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonAdminController_getEventsIdContentPack',
    });
  }

  @Put('events/:id/content-pack')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSeasonAdminController_putEventsIdContentPack',
    summary: 'DRAFT · PUT /api/admin/v1/events/{id}/content-pack',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_season:write')
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ContentPackDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  putEventsIdContentPack(@Body() _input: ContentPackInputDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonAdminController_putEventsIdContentPack',
    });
  }

  @Post('inquiries/:id/answer')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_postInquiriesIdAnswer' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write')
  @ApiDataResponse(ResultsInquiryDto)
  postInquiriesIdAnswer(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: InquiryAnswerInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.inquiries.answer(req.principal!, id, input, auditActor(req)),
    );
  }

  @Post('events/:id/content-pack/publish')
  @PlanMutation()
  @ApiOperation({
    operationId: 'PlanSeasonAdminController_postEventsIdContentPackPublish',
    summary: 'DRAFT · POST /api/admin/v1/events/{id}/content-pack/publish',
    description:
      'Contract draft. Auth/CSRF and request validation run first; an authorized valid request returns 501 NOT_IMPLEMENTED until this operation is delivered.',
  })
  @ApiExtension('x-implementation', 'draft')
  @RequirePermissions('ecosystem_season:write')
  @HttpCode(200)
  @ApiParam({ name: 'id', type: String })
  @ApiDataResponse(ContentPackDto)
  @ApiResponse({
    status: 501,
    type: ErrorResponseDto,
    description: 'NOT_IMPLEMENTED; contract published before business implementation',
  })
  postEventsIdContentPackPublish(@Body() _input: PlanVersionDto) {
    throw new BizException('NOT_IMPLEMENTED', 501, {
      module: 'season',
      operationId: 'PlanSeasonAdminController_postEventsIdContentPackPublish',
    });
  }
}
