import { EventOperations } from '../../domain/ecosystem/event-operations';
import {
  EventOperationsDto,
  EventOperationsInputDto,
  EventDutyPreparationDto,
  EventDutyImpactDto,
} from '../../domain/ecosystem/event-operations.dto';
import { ContentPacks } from '../../domain/ecosystem/content-packs';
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
import { ApiTags, ApiOperation, ApiExtension } from '@nestjs/swagger';
import { AdminAudience, RequirePermissions } from '../../common/security';
import { ApiDataResponse } from '../../common/openapi';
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
  ContentPackQueryDto,
  ContentPackSummaryDto,
} from '../../domain/ecosystem/season.dto';
import { PlanVersionDto } from '../../domain/ecosystem/shared.dto';

@ApiTags('Plan · season · admin')
@AdminAudience()
@Controller('/api/admin/v1')
export class PlanSeasonAdminController {
  constructor(
    private readonly inquiries: Inquiries,
    private readonly packs: ContentPacks,
    private readonly eventOps: EventOperations,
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

  @Get('content-packs')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonAdminController_listContentPacks' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:read')
  @ApiDataResponse(ContentPackSummaryDto, { page: true })
  listContentPacks(@Req() req: HttpRequest, @Query() q: ContentPackQueryDto) {
    return this.packs.list(req.principal!, q);
  }
  @Get('events/:id/content-pack')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonAdminController_getEventsIdContentPack' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:read')
  @ApiDataResponse(ContentPackDto)
  getEventsIdContentPack(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.packs.get(req.principal!, id);
  }
  @Post('events/:id/content-pack/generate')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_generateContentPack' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write')
  @ApiDataResponse(ContentPackDto)
  async generateContentPack(@Req() req: HttpRequest, @Param('id') id: string) {
    await planWrite(this.idem, req, () => this.packs.generate(id, req.principal!, auditActor(req)));
    return this.packs.get(req.principal!, id);
  }
  @Put('events/:id/content-pack')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_putEventsIdContentPack' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write')
  @ApiDataResponse(ContentPackDto)
  putEventsIdContentPack(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: ContentPackInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.packs.save(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('events/:id/content-pack/unpublish')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_unpublishContentPack' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write')
  @ApiDataResponse(ContentPackDto)
  unpublishContentPack(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.packs.unpublish(req.principal!, id, input.version, auditActor(req)),
    );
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
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_postEventsIdContentPackPublish' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write')
  @ApiDataResponse(ContentPackDto)
  postEventsIdContentPackPublish(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: PlanVersionDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.packs.publish(req.principal!, id, input.version, auditActor(req)),
    );
  }
  @Get('events/:id/operations')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonAdminController_eventOperations' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:read')
  @ApiDataResponse(EventOperationsDto)
  eventOperations(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.eventOps.get(req.principal!, id);
  }
  @Patch('events/:id/operations')
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_saveEventOperations' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write')
  @ApiDataResponse(EventOperationsDto)
  saveEventOperations(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() input: EventOperationsInputDto,
  ) {
    return planWrite(this.idem, req, () =>
      this.eventOps.save(req.principal!, id, input, auditActor(req)),
    );
  }
  @Post('events/:id/operations/prepare')
  @HttpCode(200)
  @PlanMutation()
  @TransactionalAudit()
  @ApiOperation({ operationId: 'PlanSeasonAdminController_prepareEventOperations' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:write', 'ecosystem_operations:write')
  @ApiDataResponse(EventDutyPreparationDto)
  prepareEventOperations(@Req() req: HttpRequest, @Param('id') id: string) {
    return planWrite(this.idem, req, () =>
      this.eventOps.prepare(req.principal!, id, auditActor(req)),
    );
  }
  @Get('events/:id/operations/impact')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ operationId: 'PlanSeasonAdminController_eventDutyImpact' })
  @ApiExtension('x-implementation', 'implemented')
  @RequirePermissions('ecosystem_season:read', 'ecosystem_operations:read')
  @ApiDataResponse(EventDutyImpactDto)
  eventDutyImpact(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.eventOps.impact(req.principal!, id);
  }
}
